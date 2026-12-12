# Overlap: the R/GA alumni party game

Live at `https://www.jtubert.com/rga/` once `rga/config.js` has a Firebase config.
Projector leaderboard: `https://www.jtubert.com/rga/#board`.

## How it plays

1. Guests open the link (the projector page shows a QR for it), enter their name,
   the years they were at R/GA, office and discipline. No login: Firebase
   anonymous auth ties them to that browser.
2. Each phone shows a personal QR code. When two people meet, one scans the
   other's code with the **Scan** button (or the phone's camera app).
3. Both phones get a card: how many years they overlapped, a timeline, and
   whether they shared an office or discipline. **Both people score from one
   scan**, and the one who was scanned gets the card live on their phone.
4. The leaderboard ranks by **people met whose years overlapped with yours**,
   ties broken by total shared years. Meeting someone from another era counts
   as "met" but scores nothing.

Years count inclusively: 2008 to 2012 and 2012 to 2015 overlap by 1.

Phones cannot touch to exchange data from a web page: iPhones give browsers no
NFC at all, and Android's Web NFC reads tags, not other phones. Holding the
phones up and scanning is the "touch".

## One-time setup (about 5 minutes)

1. https://console.firebase.google.com > **Add project**. Analytics not needed.
2. **Build > Authentication > Get started > Sign-in method > Anonymous > Enable.**
3. **Authentication > Settings > Authorized domains**: add `www.jtubert.com`.
4. **Build > Firestore Database > Create database**, production mode, any region
   near the party.
5. **Firestore > Rules**: replace everything with `tools/rga/firestore.rules`,
   then **Publish**.
6. **Project settings (gear) > General > Your apps > Web (`</>`)**, register an
   app (no hosting), copy the `firebaseConfig` object into `rga/config.js`.
7. Push. Open `/rga/` on two phones and connect them as a check.

**Plan:** the free Spark plan allows 50,000 reads a day. A party of ~100 people
playing for a few hours should stay under it, since each phone only listens to
its own connections and the leaderboard tab while it is open. To be safe,
switch to Blaze (pay as you go) with a $5 budget alert; a party costs cents.

## Fairness

`firestore.rules` is what keeps the score honest, not the page:
- a connection needs the other person's secret token, which is only in their
  QR code, so you cannot connect with someone you have not scanned;
- the overlap is recomputed from both profiles in the rules;
- both counters move in the same write as the connection, by exactly what it is
  worth, and nobody can edit their own score or change their years once
  they have connected.

What it cannot stop is one person making fake profiles in other browsers and
scanning them. If a suspicious name tops the board, delete its `players` doc in
the Firestore console.

After the party: delete the Firestore data, or the whole Firebase project.

## Files

- `rga/index.html`, `rga/app.js`: the game. No build step.
- `rga/config.js`: Firebase config and the event name.
- `rga/vendor/`: Firebase SDK, jsQR (scanner fallback where the browser has no
  `BarcodeDetector`, e.g. iPhone) and qrcode-generator, vendored so nothing
  depends on a CDN at the venue. Rebuild with `sh tools/rga/build.sh`.
- `tools/rga/firestore.rules`: the security rules.

## Testing locally

With the Firebase emulator (`npx firebase emulators:start --only firestore,auth
--project demo-rga`, rules from this folder) and any static server on
`localhost`, open `http://localhost:4000/rga/?emu`. The `?emu` flag only works
on localhost.

`tools/rga/test/` holds the checks this was verified with: `rules.test.mjs`
(31 rule cases, including forged tokens and inflated scores) and `e2e.cjs`
(two to four browsers joining, connecting by link and by a faked camera feed,
and the leaderboard). Both run under `npx firebase emulators:exec` with
`firebase`, `@firebase/rules-unit-testing`, `playwright`, `jsqr` and `pngjs`
installed.
