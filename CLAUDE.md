# jtubert.com

Personal site for Juan (John) Tubert, CTO at Tombras. Jekyll, built and served by
GitHub Pages from `github.com/jtubert/jtubert.github.io`. Live at
`https://www.jtubert.com`.

## The two surfaces

Everything is driven from one Google Sheet, and every entry appears twice:

1. **The homepage** is a single **AMP Web Story** (`index.markdown`). One
   `amp-story-page` per sheet row.
2. **`/work/<id>/`** is a normal HTML page per entry, plus the **`/work/`**
   landing. These exist because the story alone gave all 52 entries one URL,
   which is unindexable. The landing lists every entry on the page, grouped by
   year, from `_data/work_list.json`. The entry pages carry the same entries in
   a drawer behind the edge tab, from `_data/nav.json`. Both are rendered
   server-side.
3. **`/about/`** is the answer to "who is Juan Tubert?", built for answer
   engines: a 40 to 80 word third-person answer directly under the name, then
   question-shaped headings, each with a direct answer, then lists, tables and a
   link to the post it came from. It is generated entirely from
   `_data/person.yml` and `_data/about.yml`.
4. **`/bio/`** is his own third-person biography, verbatim from him (October
   2026), from `_data/bio.yml`, one entry per paragraph. It states facts
   `/about/` does not carry (R/GA Buenos Aires, PayWithaTweet, Nike+, the Clio
   AI Specialty Award for PODS). A WebPage `about` the Person, not a second
   ProfilePage. `llms.txt` repeats the text.
5. **`/press/`** lists interviews and quotes, articles he wrote, and coverage of
   the work, from `_data/press.json`. An item is either a post (`id`) or an
   outside link with no post (`url`, with its own `date`). The generator fills in
   post dates, sorts, and writes `_data/press_list.json`. **A new sheet row filed
   as INTERVIEW, QUOTE or PODCAST joins the first group by itself**, with the
   sheet's title until it gets a line in `press.json`. A box of counts drawn as
   the logo's lines once topped the page; he did not like it and it was removed
   (December 2026). The logos are the items with `featured`
   set, in that order, from `assets/press/`: cut from a graphic he supplied
   (December 2026) and not redrawn or recoloured. **A logo opens the article
   itself** in a new tab, from the post's sheet `link` (`source` in
   `press_list.json`), and falls back to the post only when it has no outside
   link; the rows in the list still go to the posts. He asked for this in
   December 2026, after the La Nación logo led to his page. "Featured in" covers him and
   the work, since AP and Fast Company do not name him. Left out on purpose:
   staff announcements that only list his name, reprints of one press release,
   and LBB's "Soul of Production", which interviews Chad Hopenwasser. On phones the
   header has no room for the link; the footer carries it. A small row of links
   under the header on `/press/`, `/about/` and `/bio/` repeated the header; he
   had it removed (December 2026).

## Content pipeline

```
Google Sheet  ->  _data/stories.csv  ->  work/<id>.md  ->  _site/work/<id>/
                (script.sh, curl)      (generate-entry-pages.py)   (jekyll)
```

**`_data/stories.csv` is overwritten by `npm run download`. Never hand-edit it,
and never store anything there you cannot regenerate.** Anything that must
survive a download lives in the repo instead:

| Repo-side, survives download | What it is |
|---|---|
| `_work_bodies/<id>.md` | The long-form body for an entry. One per entry; all 49 have one. |
| `_data/selected.yml` | The hand-picked ids that lead `/work/` as cards. Currently `telemundo`, `ojo3`, `agenciasargentinas`. |
| `_data/pick_titles.yml` | Short titles for those cards, keyed by id. Without one a card shows the sheet title up to its first colon, which is wrong when the colon follows a label ("Talk: ...") or there is none. |
| `_data/summaries.yml` | Fallback summaries, used only when the sheet column is empty. |
| `_data/lanes.yml` | Which of the three lines on `/work/` each `category` sits on, and the filter labels. The generator warns about a category that is missing. |
| `_data/thumb_focus.yml` | Vertical crop for a `/work/` list thumbnail that the default cuts badly. |
| `assets/thumbs-src/<id>.jpg` | Hand-made card art, 3:2, that overrides the derived card. |
| `_data/media_links.yml` | Entries whose hero opens a PDF. `id: <url> | <optional caption>`. |
| `_data/audio.yml` | Entries with an episode to play. Same `id: <url> | <caption>` format. |
| `_data/extra_images.yml` | Entries with a second picture under the hero, after its captions. `id: <url> | <alt text>`. Currently `sxsw` and `latinoaisummit`. |
| `_data/embeds.yml` | Entries whose entry-page hero is a broadcaster's player iframe instead of the sheet's asset. `id: <iframe src> | <iframe title>`. The story keeps the sheet's asset, since AMP cannot frame the player. Jekyll parses it as YAML, so no `: ` in a title. Currently only `telemundo`. |
| `_data/person.yml` | **The facts about him, stated once.** Every Person node in the structured data, `/about/` and `llms.txt` read it. Change a fact here and nowhere else. |
| `_data/bio.yml` | The `/bio/` text, his own words. Edit the wording here, not in the page. |
| `_data/press.json` | The `/press/` list: groups, outlets, one-line descriptions and outside links. |
| `_data/about.yml` | The `/about/` questions. `lead` is both the visible answer and the FAQPage text, so they cannot drift. |
| `_data/schema_types.yml` | Entries more specific than CreativeWork, keyed by id. Currently only `book` (Book, with its two co-authors). |
| `_data/titles.json` | Hand-written short `<title>` forms for posts too long even without the name suffix. Each records the sheet title it was written for, and is ignored with a warning once that changes. |
| `_data/thumb_alt.yml` | Alt text for the `/work/` pick thumbnails, describing the image rather than repeating the title beside it. |

Generated, do not edit by hand: `work/*.md`, `_data/featured.json`,
`_data/years.yml`, `_data/lastmod.json`, `_data/work_list.json`,
`_data/wide_videos.json`, `_data/press_list.json`,
`_data/thumbs.json`, `assets/thumbs/*`.

## Commands

```
npm run download_and_deploy   # the usual one: download, generate, thumbs, commit, push
npm run local                 # generate, then jekyll serve
npm run build                 # generate, then jekyll build
npm run generate_pages        # tools/generate-entry-pages.py
npm run generate_thumbs       # tools/generate-thumbs.py  (must run AFTER generate_pages)
npm run indexnow              # tools/indexnow.py --wait: tell Bing what changed, once Pages is live
python3 tools/ga-report.py    # GA4 digest; --days N, or --now for the last 30 minutes
python3 tools/sheet.py show|get|set <id> [column] [value] [--dry-run]   # edit the sheet itself
python3 tools/sheet.py add <new id> --before <id> column=value ...   # a new row, orders shift down
```

`sheet.py set` writes in the column's own type and then re-downloads the CSV
to confirm the cell survived; it exits non-zero if the download disagrees, and
refuses an em dash. Run `npm run download_and_deploy` afterwards as usual. `add` inserts
above the given row, takes its `order` and moves every row below down one,
as new rows have always been added by hand, then checks every value in the
download. An upcoming event is fine: until its month arrives, an entry is dated by its
write-up's last git change (`published_date()`), never by its future month
and never by today, which changed every build and made its lastmod say "now".

`download_and_deploy` ends with `indexnow`, which waits for the GitHub Actions
run deploying that exact commit to succeed (through `gh`) and only then submits,
so Bing is never sent to the previous build.

Order matters: `generate_thumbs` reads `_data/featured.json` and
`_data/work_list.json`, which `generate_pages` writes. It exits non-zero if
either is missing.

`npm run deploy` is `git add . && git commit && git push` with a generic
message. Prefer a real commit message when the change is worth explaining.

## Adding or changing content

**A new sheet row** does nothing until `npm run download_and_deploy` runs. Then
one row automatically produces: the `/work/<id>/` page, its listing on `/work/`
under the right year, a sitemap entry, a page in the AMP story, repointed
prev/next arrows on its neighbours, an updated "All N pieces of work" count, and
a CTA label derived from the link's destination. Deleting a row removes all of
that on the next run.

A row needs an **`id`** and a **`title`**. Rows with a blank or `N/A` title are
skipped, which is why `clio` and `google` have no pages. `order` controls
position.

A new row gets **no body** until `_work_bodies/<id>.md` exists, and will **not**
appear in "Selected" unless added to `_data/selected.yml`.

**Templates** are chosen per row by the sheet's `template` column, resolved as
`_includes/templates/<TEMPLATE>.html`: `DEFAULT` (46), `FULL-VIDEO` (4),
`QUOTE` (1), `HOMEPAGE` (1, the cover). Note `template: QUOTE` is what makes an
entry render as a pull quote; the `category` column also has a `QUOTE` value
which means something else entirely (quoted in someone else's article).

## Writing rules

- **No em dashes.** Anywhere in site copy: bodies, summaries, titles, headlines.
  Restructure the sentence instead of substituting another dash. The only
  remaining ones are the `<title>` separators (`Work — Juan (John) Tubert`) and
  the homepage's `sr-only` h1, which are deliberate and unresolved.
- `/about/` and `llms.txt` are **third person**, unlike the bodies: they exist
  to be quoted by something else, and a quoted "I" loses its subject.
- Bodies are one or two paragraphs, roughly 60 to 150 words, first person, plain.
  Ground them in the linked source. Where the link is a LinkedIn post or there is
  none, stay short and claim only what the entry itself supports.
- Cross-link entries with `[text](/work/<id>/)`. There are 49 such links; keep
  them resolving and never self-referential.
- Never invent facts to fill a page. Several bodies were written from PDFs the
  user supplied (`Mirren Live slides 2026.pdf`, `LA Presentation.pdf`,
  `AdAi presentation 2024.pdf`), which are in the repo root.

## Layout

Stylesheets are inlined: `_includes/css/head.css` for the AMP story,
`_includes/css/site.css` for the tokens, header and footer every ordinary page
shares, then `work.css` for `/work/` or `entry.css` for the entry pages,
`/about/` and `/bio/`.

**The JT logo** (December 2026) is three parallel lines ending in dots, in
`_includes/logo/`. The header is `_includes/masthead.html` and the footer
`_includes/site-footer.html`. The orange `--accent` is for fills, lines and dots
only: as text on the cream it is 2.9:1, so words use `--link`. The AMP
story uses the same colours, lane glyphs and icons (`favicons-site.html` is the
only icon include). Its mark is one `<symbol id="jt-mark">` in
`_includes/logo/mark-story.svg`, defined once on the cover and referenced by
each page, because inlining it per page added about 50 KB. The publisher logo is
`assets/logo/publisher.png`.

**The tagline** (December 2026) is "Connecting business, creativity and
technology", drawn as the logo with its three lines running on into the three
words: `_includes/logo/tagline.svg`, on `/work/` and on the story's last page.
`/about/` prints it from `tagline` in `person.yml`. The same three lines still
sort posts by type (`_data/lanes.yml`); he chose to keep both meanings rather
than re-sort the posts. A version with the lines meeting in an orange hub was
live for an evening, and six other placements were drawn; he preferred the lines
simply running to the words, unjoined. Do not join them.

**JT Routes** is a typeface drawn from the logo, in `assets/fonts/`, built by
`tools/build-font.py`. Capitals, figures, punctuation and Spanish accents; lower
case maps to capitals. Nothing on the site loads it yet. For large, short text
only: small, the three lines blur together. Not beside the JT, which it repeats.

**`FULL-VIDEO` and landscape clips.** The template fills the page, which crops the
sides off a landscape video, so the generator measures each one with `ffprobe`
into `_data/wide_videos.json` and those get `.pg-wide`: the whole frame on
black. Nothing to set in the sheet. `gatorade` was the first.

**The story's last page** is `templates/END.html`, added by `index.markdown`
after the sheet's rows, so it is not a post and `story_complete` fires on it.
The three lines once also ran down the left of every story page; he saw it live
and did not like it (December 2026). Do not bring them back.

**The cover reel has the logo baked in.** `assets/homepage-cover.mp4` (18.9 s)
opens with the tagline drawing itself on black for 5.1 s; the last pulse opens
into cream from the Technology dot, and the logo shrinks to where the reel's own
opening line has it. It carries its own titles, so all of this is an edit to the
video, not elements over it, and changing any of it means re-editing the video.
`homepage-cover.jpg` is the finished tagline on black, to match how the video
starts. The untouched reel is in git history at `03ef337`.

The projects grid has a Gatorade row (the film at 56.6 s, for the orange tent, at
his request), made by trimming the other three rows; its label moved with them.

The reel has a soundtrack (December 2026): blips and synth notes made for it, no
samples, nothing to license. Stories start muted; the player shows a speaker
button because the file has an audio track.

**The logo draws itself on every page view**, with sound: the large mark on
`/work/`, the header's elsewhere. `_includes/logo-draw.html` puts `.draw` on
`<html>` and plays `assets/logo-draw.m4a`, the cover reel's soundtrack from
0.15 s to 3.25 s (first blip on the first dot, the word chimes near the words),
faded out and 3 dB down. Browsers refuse sound before a click or tap, and
Safari and Firefox refuse it by default, so a refused play is ignored and the
logo draws in silence. No sound button, by his choice (December 2026). Reduced
motion draws nothing and plays nothing.

**Entry pages** (`_layouts/entry.html`). Flat DOM in the order head, media, CTA,
body, which is exactly what a phone should stack, so mobile carries no rules at
all. Above `62rem` the container is `83.5rem` (`.wrap-entry`), the header's own measure, and `.entry-main`
becomes a two-column grid: media in the left column, everything else in the
right. The grid has an **empty fourth row at `1fr`**; without it the media,
spanning the real rows, stretches them and opens gaps under the meta, CTA and
body. `ojoquote` has no media and falls back to a centred column via
`.no-media`.

**The masthead is sticky on every page and width**, at z-index 6 under the scrim
and drawer. It slides away while the footer's logo is on screen, since the two
are identical (`.at-foot`, set in `site-footer.html`), and comes back on
scrolling up. It moves with `top`, never a transform, which would re-anchor the
fixed "All posts" tab inside it.

**`/work/` landing** (`work/index.html`, `work.css`). A dark intro with the large
logo and three cards, then the list. Three lines (`.rail`) run
its whole length, one per lane, and each post is a dot on its own. The rail is
one absolutely placed element rather than a piece per row, so there are no
seams, and `--p` is both the gap between lines and the 45 degree step at their
ends. Everything is in the markup: the script only filters, searches, and folds
the years before the newest two, which with scripting off simply stay open.

**The list is sorted by month; the drawer is not.** The drawer and prev/next
follow the sheet's `order`, which is hand-set and puts an October talk below a
September article. `/work/` prints the month beside each row, so
`write_work_list()` sorts it. The two orders differ on purpose.

## Image and video specs

| Where | Aspect | Deliver | Notes |
|---|---|---|---|
| Story page media (`DEFAULT`) | **3:2** | 1200x800 | Well is a constant 3:2, `object-position: 50% 40%` so the crop favours the top. Max rendered 530px CSS. |
| `/work/` cards | **3:2** | 960x640 | Up to 395px CSS wide. From `assets/thumbs-src/` where there is art, else the asset. |
| `/work/` list thumbnails | **3:2** | 288x192 | 96px wide, 72 on phones. One per entry, about 600 KB in all, lazy-loaded. |
| Homepage cover video | **9:16** | portrait | Full bleed. |

**The sheet's `preview` column is a story-only image** for an image row whose
`asset` the 3:2 well would crop badly, such as the portrait 4:5 speaker card on
`latinoaisummit`: the entry page and og:image keep `asset`, the story shows
`preview`. Blank means the story uses `asset`, as every other row does. Cut the
preview to 3:2 between the card's text, measured, not guessed.

Hand-made card art goes in `assets/thumbs-src/<id>.jpg` and beats the derived
card. The list always uses the entry's own picture. `tools/generate-thumbs.py`
records each source's path and content hash in `_data/thumbs.json`, so swapping
art in or deleting it invalidates correctly and a fresh clone rebuilds nothing.
Where a poster is nearly blank (`ojo_long`, `ny1`) it pulls a real frame from
the video instead.

## Behaviour worth knowing

- **Mute note.** Videos autoplay muted, so video pages show "Plays muted. Use the
  player controls for sound." It only appears where the clip actually has an
  audio track: the generator runs `ffprobe` per asset and sets `has_audio`. Four
  clips are silent screen recordings (`comfyui`, `gifmaker`, `test`, `work2025`)
  and correctly show nothing. No ffprobe means no note, rather than a false
  promise of sound.
- **CTAs** open in a new tab with `rel="noopener noreferrer"` and are labelled
  from the link's **destination**, not the media type: outlet-named where the
  domain is known ("Read the article in AdAge"), generic otherwise. Both story
  templates carry the outlink: `DEFAULT` and `FULL-VIDEO`. `FULL-VIDEO`
  hardcodes its label, so a search for the shared markup will miss it.
- **Hero PDFs.** `_data/media_links.yml` gives an entry a PDF of the original.
  On image entries the hero itself becomes the link; on video entries only the
  caption does, since a clickable video would swallow the player controls.
  Percent-encode spaces in the path. The caption defaults to the article
  wording, so decks pass their own after a `|`.
- **Audio.** `_data/audio.yml` puts a player under the hero. `preload="metadata"`
  so the file is not fetched until play. Encode speech as mono: the source for
  `podcast` was 320kbps dual-mono stereo at 80 MB, and 64kbps mono is 16 MB with
  no audible loss, since its side channel measured 0.08% of the mid.
- **The `/work/` video backdrops are retired** (December 2026). The five clips are
  still in `assets/bg/` but nothing loads them.
- **Byte-range requests matter when a video is seeked.** GitHub Pages serves
  them, `python3 -m http.server` does not, so against a plain local server a
  seek silently does nothing. Check `video.seekable.end(0)`: the duration means
  ranges work, `0` means the server, not the page, is what you are measuring.
  Nothing seeks right now, but the trap cost an hour once already.
- **Analytics is one property behind two completely different tags.** The
  measurement ID lives once, in `_config.yml` as `google_analytics`
  (`G-E3ESTKPCC8`), because the two surfaces cannot share a tag: AMP forbids
  arbitrary `<script>`, so the story carries `<amp-analytics type="gtag">` in
  `_layouts/default.html` while `/work/` and the entry pages include the
  ordinary gtag.js snippet from `_includes/analytics.html`. Putting the wrong
  one on either surface fails: gtag.js breaks AMP validation, and
  `amp-analytics` does nothing on a normal page.
  The story's triggers previously sent `event_name: "custom"` with UA's
  `event_action` / `event_category` / `event_label`. GA4 has no such fields, so
  that reported every interaction as a single event called "custom"; the names
  are now the events themselves (`story_progress`, `story_complete`,
  `cta_click`, `story_click_through`, `story_link_focus`) and everything else
  is an ordinary parameter, arriving as `ep.*`.
  The old `UA-186073653-1` property it all pointed at had been dead since
  Google shut Universal Analytics down in 2023.
- **Event tracking is explicit, not inherited.** Enhanced measurement's
  "Outbound clicks" is enabled on the stream but was observed NOT firing on the
  CTA, which is the most important click on the site, so nothing in
  `_includes/analytics.html` relies on GA detecting anything by itself. It
  emits `outbound_click` (any other host, with `link_kind` saying whether it
  was the CTA, the logo, a body link and so on), `pdf_open`, `menu_open`,
  `menu_nav`, `pick_click`, `list_click`, `press_click`, `pager_nav` and `audio_play`. Some
  cannot be caught by a link listener and report from their own handlers:
  `pager_nav` with `method` `key` or `swipe` from the script in
  `_layouts/entry.html`, and `list_filter` and `list_expand` from
  the list in `work/index.html`. `backdrop_shown` ended with the backdrops. Every call goes through `window.jtEvent`, so a
  blocked gtag.js is a no-op rather than a TypeError that takes the rest of the
  page's script with it. The AMP story cannot use any of this and has its own
  triggers.
- **The story cover links to `/work/`**, via its own `amp-story-page-outlink`
  reading "See all N posts". It exists for crawling: before it, the homepage
  (for a while the only page Google had indexed) linked to nothing but other
  sites, so every `/work/` page was an orphan reachable only through the
  sitemap. One link is enough, since `/work/` lists everything. It is on the
  cover because every other page already spends its single outlink on the
  external article, and the href is absolute because the story can be served
  from an AMP cache on another host.
- **Story CTA clicks were never tracked until September 2026.** The
  `anchorClicks` trigger selected `a.cta-a`, a class left over from the retired
  `amp-story-cta-layer` that matched none of the 42 outlink anchors, so it was
  dead under UA and stayed dead through the move to GA4. It now selects
  `amp-story-page-outlink a`. AMP sends these hits as image pixels, so an
  in-page `fetch`/`sendBeacon` hook sees nothing; read the browser's network
  log instead.
- **Answer-engine basics, and why each is the way it is.**
  - **One entity.** Every page's JSON-LD is a `@graph` holding the same
    `Person` (`https://www.jtubert.com/#person`) and `WebSite` nodes from
    `_includes/jsonld/`, with the page's own node pointing at them by `@id`. The
    homepage used to carry a second Person that disagreed with the rest (homepage
    as his URL, a story poster as his photo, only LinkedIn as identity) and an
    Article naming him as an Organization. Conflicting facts are exactly what
    lowers an answer engine's confidence. A check that all 52 pages emit a
    byte-identical Person node is the fastest way to catch a regression.
  - **Dates are full ISO 8601 datetimes at the start of the day**, e.g.
    `2026-09-16T00:00:00-04:00`. Google's Profile page markup rejected the bare
    `YYYY-MM-DD` as an "Invalid datetime value for dateModified". Start of day
    rather than the exact commit time keeps them stable: an uncommitted change is
    dated before its commit exists, and an exact time would change again on the
    next run, churning every page and resubmitting it to IndexNow.
  - **`<title>` is at most 65 characters.** Bing Site Scan flagged "Title too
    long" on exactly the 22 pages over 71, mostly from the 21-character
    " — Juan (John) Tubert" suffix. The generator's `seo_title()` uses the full
    suffix if it fits, then " — Juan Tubert", then the title alone, and posts
    too long even alone use `_data/titles.json`. **14 posts carry no name in
    their title, by the user's choice (September 2026)**; do not add short forms
    for them. The h1, og:title and structured data keep the full sheet title.
  - **Every image has real alt text.** Bing reports `alt=""` as missing even
    though it is correct for a decorative image, so the `/work/` thumbnails
    describe their pictures from `_data/thumb_alt.yml`.
  - **Dates are real.** `last_modified_at`, `dateModified`, "Page updated" and
    sitemap `lastmod` all come from `git_date()` in the generator: the last
    commit touching the file, or today if it has uncommitted changes. They used
    to be the build clock, on two URLs, and absent on the other 49. An entry's
    date follows its `_work_bodies` file, not the CSV, because a download
    rewrites the whole CSV and would stamp all 49 as changed.
  - **The source is a `citation`, not `sameAs`.** `sameAs` asserts two URLs are
    the same thing; an entry page is a write-up of an article, not the article.
  - **`robots.txt` names the AI crawlers in one shared group** with `*`. A
    crawler matching a named group ignores `*` entirely, so separate groups
    would each have needed `/test/` repeated. **`Disallow` precedes `Allow`**:
    Google takes the longest match so order is irrelevant to it, but a parser
    taking the first match reads `Allow: /` and never reaches `/test/`. The old
    file had that order and blocked nothing for such parsers. Check with
    Python's `urllib.robotparser`, which is first-match, as the strict case.
  - **`llms.txt` is generated** from the same data. The hand-written one told
    AI systems the site was "a single AMP Web Story" with "no separate URLs per
    entry", which had been false since `/work/` shipped.
  - **IndexNow's key is public by design**: it is the 32-character hex `.txt`
    at the root, and IndexNow verifies ownership by fetching it.
  - **IndexNow submits pages whose live HTML changed**, fingerprinted with
    whitespace collapsed and stored in `tools/.indexnow-sent.json` (gitignored,
    per machine). The first version compared git-derived dates and missed real
    changes: those dates follow the post bodies, so a same-day edit to
    structured data or to `/about/` changed no date and sent nothing, and its
    `--wait` returned before the deploy had finished because the dates already
    matched. Built HTML is byte-identical across rebuilds with no content change
    (only `feed.xml` has a timestamp and it is not submitted), which is what
    makes fingerprinting sound. A second run straight after a submission must
    report nothing changed; if it ever resubmits, a page has started varying
    between requests.
  - **`--wait` checks the CDN rather than sleeping.** GitHub Pages stamps every
    file with the deploy's time in `Last-Modified`, so a page older than the
    deploy run's `createdAt` is still the previous build, and the set is re-read
    until none is. A fixed 20-second sleep did this job before, and a slow CDN
    would have had the old HTML recorded as current and the change silently
    skipped until some later deploy. Nothing is recorded unless a run
    completes: an HTTP error, a network failure or a CDN that never catches up
    all exit with a message and leave the fingerprints alone, except that
    during `--wait` a failed fetch counts as "not ready yet" and is retried
    until the CDN window closes. Only the **newest** deploy run for the commit
    decides, since the workflow can be started by hand and a commit can have a
    cancelled run followed by a rerun. A page with no `Last-Modified` is
    treated as fresh but warned about, so the check never hangs and never
    silently stops happening. `--urls` reads and records only the pages it
    names, refuses any URL not on the site before fetching it, and once
    recorded every page, which marked unrelated pending changes as sent.
  - **GA4 already has an "AI Assistant" channel; do not build one.** Its
    default channel group includes it, and the rules there only match labels
    Google assigns upstream (`eachScopeDefaultChannelGroup` EXACT "AI
    Assistant", likewise "Referral"), so a session carries one label or the
    other and the channels' order in the list is irrelevant, even though AI
    Assistant is listed after Referral. A custom channel group was attempted in
    September 2026 before this was found, and is unnecessary. `ga-report.py`'s
    "Arrived from AI assistants" uses that label, with a source regex as a
    backup. It only sees click-throughs from a cited link; being mentioned
    without a click leaves no trace in GA. Bing Webmaster Tools' **AI
    Performance** report is what covers citations.
- **The book's title is "How to Design", and the cover image says "Build" on
  purpose.** Checked against the Amazon listing (`B0GK86JBSR`), which is what
  retailers and answer engines index: *You Work for Your User: How to Design
  User-Centric Products in the Age of AI*, by Brian Hanley, Juan Tubert and Rick
  Barber in that order, ISBN 9798245898667 (check digit verified). The site
  text already matched it. `assets/book.png` is a styled mockup reading "How to
  Build"; the user chose to keep it in September 2026. Do not "fix" the text to
  match the image, and do not raise the mismatch again.
- **About page facts were confirmed by the user in September 2026**: Tombras as
  "an independent advertising agency", "Buenos Aires, Argentina" as where he is
  from, `x.com/jtubert` as his, and both R/GA titles.
- **Education, languages and the awards table on `/about/`** come from his
  LinkedIn data export (December 2026), not from a `/work/` page: a BFA from the
  School of Visual Arts (1993 to 1997), English and Spanish, and the awards his
  work won, worded as the teams' awards rather than his own. Person.`award`
  stays his personal honour only. A 2011 Cannes Grand Prix on LinkedIn is left
  out because its entry names no campaign.
- **`/writing/<slug>/`** holds his old R/GA Tech Blog posts, republished from
  the Wayback Machine (`_layouts/article.html`). R/GA FutureVision pages could
  not be recovered: the archive kept only R/GA's 404 shell.
- **He started at Tombras in April 2022**, not June: his LinkedIn post announcing
  the role is dated April 18, 2022 (the "leaving R/GA" post, April 8), which is
  what Crunchbase and The Org say. Corrected in October 2026 in `person.yml`,
  `/about/`, the `tombras` body and the `tombras` and `rga_flash` sheet dates.
  LinkedIn activity ids encode their timestamp: `id >> 22` is epoch milliseconds.
- **`amp-story-cta-layer` is dead** in amp-story 1.0. Use
  `amp-story-page-outlink`.
- **Story CTAs cannot open in a new tab.** The runtime overwrites the anchor's
  target with `_top`, so `target="_blank"` validates but is inert. Deliberate
  upstream (ampproject/amphtml#36428): a new tab needs a trusted event and
  Safari does not treat the swipe-up as trusted, which broke navigation on iOS.
  Do not re-add it. The `/work/` entry pages are ordinary HTML and do open in a
  new tab.
- **AMP constraints**: `amp-custom` CSS is capped at 75,000 bytes and forbids
  `!important`. `amp-video` does not support `layout="intrinsic"`. Validate with
  `npx amphtml-validator _site/index.html` after touching anything in the story.

## Environment gotchas

- **`python3` resolves to different interpreters** depending on the shell.
  Homebrew's has no Pillow; miniforge's does. `generate-thumbs.py` re-execs
  itself into one that has Pillow, so do not pin a path in `package.json`.
- **Ruby/Jekyll** runs through `Gemfile.local` with a pinned PATH, already baked
  into the npm scripts. `npm run unquarantine` clears the macOS quarantine flag
  that blocks gem binaries after a fresh `bundle install`.
- **Git identity**: this is a GitHub repo, so the global noreply email is
  correct. The `jtubert@tombras.com` rule in the global CLAUDE.md applies only to
  Bitbucket remotes.
- **Writing to the sheet.** `.env` (gitignored, never commit it: the repo is
  public and `npm run deploy` is `git add .`) holds an OAuth client and refresh
  token with the Sheets scope. The tab is **`CMS`**, not `Sheet1`: the gviz
  export in `script.sh` silently falls back to the first tab, so `Sheet1` only
  works there. The `date` column holds **real dates** formatted `mmmm yyyy`,
  and the gviz CSV **drops any cell whose type differs from the column's**: a
  `date` written as the text "May 2026" downloads as blank and the entry loses
  its date. `tools/sheet.py` handles both, so use it rather than raw API
  calls; whatever writes, diff the next download against HEAD.
- **`pbcopy` mangles accents** unless `LANG=en_US.UTF-8` is set. Always set it
  when putting text on the clipboard for the sheet, and verify the round trip.

## Verification habits that have paid off here

Measure, do not eyeball, and **include a control that can fail**. Several real
bugs in this repo were only caught that way:

- A grep for `media-note` matched the inlined CSS rule on all 49 pages and looked
  like a pass. Query the rendered element instead.
- A layout "all clear" means nothing unless the same check fails somewhere. The
  responsive checks flip at exactly 992px, 0 pages below and 48 above.
- The AMP story's outlink count caught one template that a text search missed
  (41 of 42).
- `/work/`'s intro has `overflow:hidden`, so `scrollWidth` says nothing about its
  header: "About" was cut off at 320px while that check passed. Measure the
  elements, and include 320px, which is a 390px iPhone with display zoom on.
- Blank grid thumbnails came from measuring variance **across** channels; a solid
  cyan scores high. Per-channel spatial standard deviation is the right metric.

After pushing, GitHub Pages takes roughly 60 to 90 seconds. Poll the live URL and
check the actual bytes rather than assuming the deploy worked.

## Open items

- `_data/years.yml` is still generated but nothing reads it any more: it was
  only for the old `/work/` list. Harmless, but it is dead output.
- `_data/featured.json` still carries a `blurb` per entry. The picks show only
  the category and the title now, so the blurb goes nowhere.

- Six sheet cells had em dashes and were fixed by hand.
- **Mirren Live was May 13 and 14, 2026**, confirmed by the user in October
  2026. The sheet had dated it March 2026 while the body said May; the sheet's
  `date` is now `May 2026`. The agenda page renders client-side, so a plain
  fetch cannot confirm dates from it.
- `/work/ojo3/` has a portrait 9:16 video that renders about 1100px tall in the
  hero. Deliberately left as is.
- Sitemap submitted Sep 7 2026, first read Sep 11: 51 discovered, 1 indexed. The
  3 "Page with redirect" in the indexing report are the http and non-www
  variants 301-ing to the canonical homepage, which is correct.
- **Bing Webmaster Tools** is set up (imported from Search Console, September
  2026). The property covers `www`. A fresh `/about/` showed "Indexing allowed?
  No" in the Bing Index tab while the Live URL test said indexable, with no
  canonical recorded yet; nothing on the page blocks indexing. Recheck that tab;
  if it persists after a newer crawl, it is a Bing-side issue.
- `assets/tombras_logo_rgb_vert.png` and `assets/tombras-logo-alpha.png` are
  unreferenced.
- Answer-engine work that has to happen off this site: make LinkedIn, GitHub
  and any directory profiles use the wording in `_data/person.yml`.
