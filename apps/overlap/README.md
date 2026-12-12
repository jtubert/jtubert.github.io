# Overlap: the R/GA alumni party game

A phone game for an alumni party. Everyone enters their years at R/GA and gets
a personal QR code. When two people meet, one scans the other's code and **both
score** if their years overlapped. The leaderboard ranks people by how many
people they met whose years overlapped with theirs, with ties going to more
shared years.

Runs on **Vercel** (the page and one serverless function) and **Neon**
(Postgres). No accounts for guests, no Firebase.

- Game: `https://<your-domain>/`
- Projector leaderboard: `https://<your-domain>/#board` (shows a join QR)

## Deploy (about 5 minutes)

1. **Vercel > Add New > Project**, import `jtubert/jtubert.github.io`.
   - **Root Directory:** `apps/overlap`
   - Framework preset: **Other**. Leave build and output settings empty
     (Vercel serves `public/` and turns `api/` into functions).
   - Under **Settings > Git** turn on *Skip deployments when there are no
     changes to the root directory*, so blog pushes don't redeploy the game.
2. **Storage > Create Database > Neon** (or connect an existing Neon project)
   and attach it to this project. That sets `DATABASE_URL`. If you connect Neon
   by hand instead, add `DATABASE_URL` yourself under Settings > Environment
   Variables, using the **pooled** connection string.
3. **Redeploy** so the function picks up the variable. Tables are created
   automatically on the first request; there is nothing to run in Neon.
4. Optional: **Settings > Domains**, add something like `overlap.jtubert.com`
   and the CNAME Vercel asks for.
5. Check: open the site on two phones, join, scan one from the other. Both
   should show the card, and `/#board` should show both names.

After the party: `drop table links, players;` in the Neon SQL editor, or delete
the Neon database.

## How it works

- `public/index.html`, `public/app.js`: the game. No build step.
  `public/lib/` holds the QR code generator and jsQR, the scanner used where
  the browser has no `BarcodeDetector` (every iPhone).
- `api/game.js`: the whole backend. Actions: `join`, `state`, `connect`,
  `profile`, `board`.
- Joining returns a random id and key, kept in the phone's `localStorage`; the
  database stores only a hash of the key. Players stay on the same browser all
  night: a different browser or a private tab means a new player.
- Phones poll every 3 seconds while the page is visible, which is how the
  scanned person's card appears on their phone. A locked phone makes no
  requests. The leaderboard is CDN-cached for 3 seconds, so a projector and a
  room full of phones cost Neon about one query every 3 seconds.

### Why scores can't be faked

The phone never sends a score. `connect` sends only who was scanned. The
server then:
- requires that person's secret scan token, which only appears in their QR code
  (guessing an id gets a 404);
- works out the overlap itself from both people's years, counting both end
  years, so 2008 to 2012 and 2012 to 2015 overlap by 1;
- stores one row per pair, so a rescan scores nothing and both people's points
  come from that one row.

It can't stop someone making fake players in other browsers and scanning
them. If a suspicious name tops the board, delete it in Neon:
`delete from players where name = '...';` (that person's connections go with it).

### Why scanning instead of touching phones

A web page can't swap data by touching phones. iPhones give browsers no NFC
at all, and Android's Web NFC reads tags, not another phone. Holding the
phones up and scanning is the "touch".

## Run and test locally

```
cd apps/overlap
npm install
node test/dev-server.mjs          # http://localhost:3000, in-memory Postgres
DATABASE_URL=... node test/dev-server.mjs   # against a real Neon database
```

`test/e2e.cjs` (run with the dev server up) drives up to four browsers through
joining, connecting by link and by a faked camera feed, incoming cards, rescans,
the leaderboard and projector, plus direct API abuse: missing or forged auth,
wrong scan tokens, bad years, secrets in the board response, and HTML in names.
It needs Playwright with Chromium installed.
