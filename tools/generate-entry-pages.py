#!/usr/bin/env python3
"""
Generate one indexable page per story entry from _data/stories.csv.

The AMP story is a single URL, so all 52 entries share one title, one
description and one canonical. These pages give each entry its own.
Run after editing the spreadsheet; wired into `npm run generate_pages`.
"""
import csv, datetime, json, os, re, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT  = os.path.join(ROOT, 'work')
CSV  = os.path.join(ROOT, '_data', 'stories.csv')

# Accurate, non-inventive phrasing per category. Anything unlisted falls back
# to the category name itself, so a new category never breaks the build.
PHRASE = {
    'ARTICLE': 'Press coverage', 'SPEAKER': 'Speaking engagement', 'WORK': 'Work',
    'INTERVIEW': 'Interview', 'AWARD': 'Award', 'PANELIST': 'Panel',
    'JUDGE': 'Judging', 'AI TEST': 'AI experiment', 'CERTIFICATION': 'Certification',
    'BOOK': 'Book', 'VIDEO': 'Video', 'QUOTE': 'Quote', 'GAME': 'Game',
    'PODCAST': 'Podcast',
}
MONTHS = {m.lower(): i for i, m in enumerate(
    ['January','February','March','April','May','June','July',
     'August','September','October','November','December'], 1)}
MONTHS.update({m[:3].lower(): i for m, i in list(MONTHS.items())})

def blank(v):
    return not v or v.strip() in ('', 'N/A')

def iso_date(label):
    """'June 2026' -> '2026-06-01'. Returns '' when unparseable."""
    if blank(label):
        return ''
    m = re.match(r'^\s*([A-Za-z]+)\s+(\d{4})\s*$', label)
    if not m:
        return ''
    mon = MONTHS.get(m.group(1).lower())
    return f"{m.group(2)}-{mon:02d}-01" if mon else ''

def published_date(label, body_path):
    """datePublished for an entry: the first of the sheet's month, unless that
    month has not arrived. An upcoming event (the Latino AI Summit, added in
    October for November) would otherwise carry a published date, and through
    not_before() a modified date and sitemap lastmod, that have not happened
    yet, which search engines read as an error.

    Until its month arrives it is dated by its write-up's last change, from git.
    Not by today: that changed every day, so the page's dates, its sitemap
    lastmod and its IndexNow fingerprint changed on every build, the "lastmod
    that always says now" Google learns to ignore. The first build in the
    event's month moves it to the month, once."""
    iso = iso_date(label)
    today = datetime.date.today().isoformat()
    if not iso or iso <= today:
        return iso
    return (git_date(body_path) or today)[:10]


def not_before(modified, published):
    """dateModified, raised to datePublished when it falls earlier.

    datePublished is the first of the sheet's month, so a page written ahead of
    an event in a later month (the Agencias Argentinas talk, written September 25
    for October 7) came out modified a week before it was published, which reads
    as bad data. Both are kept at the start of the day, in modified's timezone.
    """
    if not modified or not published or modified[:10] >= published:
        return modified
    return published + modified[10:]


def git_date(*paths):
    """When a set of files last changed, from git, as an ISO 8601 datetime at the
    start of that day in the commit's own timezone: 2026-09-16T00:00:00-04:00.

    A full datetime because Google's Profile page markup rejects a bare date in
    dateModified ("Invalid datetime value"); it was YYYY-MM-DD until September
    2026. Pinned to the start of the day rather than the exact commit time so the
    value stays stable: an uncommitted change has to be dated before its commit
    exists, and an exact time would then change once more on the next run after
    committing, churning every generated page and resubmitting it to IndexNow.

    Feeds "Page updated", dateModified and the sitemap's lastmod. It used to be
    the build clock, which stamped every URL as modified on every deploy; Google
    learns to ignore a lastmod that always says now, and answer engines weight
    recency, so the date has to mean something. A path with uncommitted changes
    counts as today, because that change is about to ship.
    """
    rel = [os.path.relpath(x, ROOT) for x in paths if os.path.exists(x)]
    if not rel:
        return ''
    def git(*args):
        return subprocess.run(['git', *args, '--', *rel], cwd=ROOT,
                              capture_output=True, text=True).stdout.strip()
    def day_start(dt):
        return dt.replace(hour=0, minute=0, second=0, microsecond=0).isoformat()
    try:
        if git('status', '--porcelain'):
            return day_start(datetime.datetime.now().astimezone())
        stamp = git('log', '-1', '--format=%cI')
        # git writes a UTC commit as ...Z, which fromisoformat only accepts
        # from Python 3.11; older ones raise, and the except below would then
        # silently drop the date
        if stamp.endswith('Z'):
            stamp = stamp[:-1] + '+00:00'
        if not stamp:
            # a file that exists but has no commit and no uncommitted change:
            # not in a git repository, or ignored. Say so rather than dropping
            # the date without a word.
            print(f"  warning: git has no date for {', '.join(rel)}; that page gets no last-modified date")
            return ''
        return day_start(datetime.datetime.fromisoformat(stamp))
    except Exception as e:
        # never invent a date: the page omits one, but not silently
        print(f"  warning: could not read the git date for {', '.join(rel)} ({e}); "
              f"that page gets no last-modified date")
        return ''

def write_lastmod(entries):
    """Dates for the pages the generator does not write itself."""
    j = lambda *p: os.path.join(ROOT, *p)
    data = {
        'home':  git_date(CSV, j('index.markdown'), j('_includes', 'templates')),
        'work':  git_date(CSV, j('work', 'index.html'), j('_data', 'selected.yml'), j('_data', 'lanes.yml')),
        'about': git_date(j('about', 'index.html'), j('_data', 'about.yml'), j('_data', 'person.yml')),
        'bio': git_date(j('bio', 'index.html'), j('_data', 'bio.yml'), j('_data', 'person.yml')),
        'press': git_date(j('press', 'index.html'), j('_data', 'press.json')),
        'entries': entries,
    }
    with open(j('_data', 'lastmod.json'), 'w', encoding='utf-8') as f:
        json.dump(data, f, indent=1)
    return data

TITLE_LIMIT = 65
TITLE_SUFFIXES = (' — Juan (John) Tubert', ' — Juan Tubert', '')


def load_short_titles():
    path = os.path.join(ROOT, '_data', 'titles.json')
    if not os.path.exists(path):
        return {}
    with open(path, encoding='utf-8') as f:
        data = json.load(f)
    return {k: v for k, v in data.items() if not k.startswith('_')}


def seo_title(eid, title):
    """The <title> text: the longest form that fits TITLE_LIMIT.

    Bing Site Scan flagged 22 pages for "Title too long", exactly the ones over 71
    characters, and the cause was mostly the 21-character " — Juan (John) Tubert"
    added to every post. So each post gets the fullest name suffix that fits, and
    a post too long even without one uses its hand-written short form from
    _data/titles.json. The h1, og:title and structured data keep the full title."""
    short = SHORT_TITLES.get(eid)
    base = title
    if short:
        if not isinstance(short, dict) or not isinstance(short.get('short'), str) or not short['short'].strip():
            # a hand-edited entry missing "short" used to crash the whole build
            print(f"  warning: _data/titles.json entry for {eid} has no usable \"short\"; ignoring it")
        elif short.get('for') == title:
            base = short['short']
        else:
            print(f"  warning: _data/titles.json has a short title for {eid} written for a different "
                  f"sheet title; ignoring it until it is updated")
    for suffix in TITLE_SUFFIXES:
        if len(base + suffix) <= TITLE_LIMIT:
            return base + suffix
    cut = base[:TITLE_LIMIT - 1].rsplit(' ', 1)[0].rstrip(' ,:;')
    print(f"  warning: title for {eid} is {len(base)} characters with no short form in "
          f"_data/titles.json; truncated to {cut}…")
    return cut + '…'


def yaml_str(v):
    """Double-quoted YAML scalar - safe for apostrophes, colons, quotes."""
    return '"' + str(v).replace('\\', '\\\\').replace('"', '\\"') + '"'

def build_summary(title, category, date_label):
    phrase = PHRASE.get((category or '').upper(), (category or 'Work').title())
    tail = f"{phrase} by Juan (John) Tubert, CTO at Tombras"
    if not blank(date_label):
        tail += f", {date_label.strip()}"
    s = f"{title.strip()} — {tail}."
    return s if len(s) <= 158 else s[:155].rstrip(' ,—-') + '…'






BODIES = os.path.join(ROOT, '_work_bodies')


def has_audio(path):
    """Whether a clip actually carries sound. The pages autoplay muted, so they
    tell the reader to unmute - but only where there is something to hear.
    Four of the clips are silent screen recordings."""
    full = os.path.join(ROOT, path.split('?')[0])
    if not os.path.exists(full):
        return False
    try:
        out = subprocess.run(
            ['ffprobe', '-v', 'error', '-select_streams', 'a',
             '-show_entries', 'stream=codec_name', '-of', 'csv=p=0', full],
            capture_output=True, text=True, timeout=30).stdout.strip()
        return bool(out)
    except Exception:
        # no ffprobe on this machine: stay silent rather than promise sound
        return False


def write_wide_videos(rows):
    """Which FULL-VIDEO clips are wider than tall. The story fills a phone with
    these, which cuts the sides, and any captions, off a landscape one, so the
    template shows those whole instead. Read from the file, so the sheet needs
    no extra column. Without ffprobe the list is left as it was."""
    wide = {}
    for r in rows:
        asset = (r.get('asset') or '').strip()
        if (r.get('template') or '').strip().upper() != 'FULL-VIDEO' or not on_disk(asset):
            continue
        try:
            out = subprocess.run(
                ['ffprobe', '-v', 'error', '-select_streams', 'v:0',
                 '-show_entries', 'stream=width,height', '-of', 'csv=p=0',
                 os.path.join(ROOT, asset.split('?')[0])],
                capture_output=True, text=True, timeout=30, check=True).stdout
            w, h = [int(n) for n in out.strip().split(',')[:2]]
        except Exception as e:
            print(f'  wide_videos.json left as it was: cannot measure {asset} ({e})')
            return
        if w > h:
            wide[r['id'].strip()] = True
    with open(os.path.join(ROOT, '_data', 'wide_videos.json'), 'w', encoding='utf-8') as f:
        json.dump(wide, f, indent=1, sort_keys=True)
        f.write('\n')


def load_pairs(filename, default_label):
    """id: <url> | <optional caption>, one per line. Used by media_links.yml
    and audio.yml, both repo-side so a sheet download cannot clear them."""
    path = os.path.join(ROOT, '_data', filename)
    out = {}
    if os.path.exists(path):
        for line in open(path, encoding='utf-8'):
            m = re.match(r'^\s*([A-Za-z0-9_-]+)\s*:\s*(\S+)\s*(?:\|\s*(.+?)\s*)?$', line)
            if m:
                out[m.group(1)] = (m.group(2), m.group(3) or default_label)
    return out


def load_media_links():
    """Entries whose hero image opens a PDF of the original article."""
    return load_pairs('media_links.yml', 'Read the original article as a PDF')


def load_audio():
    """Entries with an episode to play on the page."""
    return load_pairs('audio.yml', 'Listen to the full episode')


def load_extra_images():
    """Entries with a second picture under the hero, with its alt text."""
    return load_pairs('extra_images.yml', '')


def load_embeds():
    """Entries whose entry-page hero is a broadcaster's player, with its title.
    The story keeps the sheet's asset, since AMP cannot frame the player."""
    return load_pairs('embeds.yml', 'Video player')


def load_selected():
    """The ids that lead /work/, from _data/selected.yml. A repo-side file, so
    it survives `npm run download` overwriting the sheet."""
    path = os.path.join(ROOT, '_data', 'selected.yml')
    ids = re.findall(r'^\s*-\s*["\']?([A-Za-z0-9_-]+)["\']?\s*$',
                     open(path, encoding='utf-8').read(), re.M)
    return ids


def write_nav(eligible, year_of):
    """Everything the in-page navigation drawer lists: all entries grouped by
    year, newest first, with the month for each. Written as JSON so the layout
    can loop it without recomputing the year carry-forward in Liquid."""
    groups = []
    for r in eligible:
        eid = r['id'].strip()
        yr = year_of.get(eid, 'Undated')
        month = (r.get('date') or '').strip().split(' ')[0][:3]
        if not groups or groups[-1]['year'] != yr:
            groups.append({'year': yr, 'count': 0, 'items': []})
        groups[-1]['count'] += 1
        groups[-1]['items'].append({
            'id': eid,
            'title': strip_tags(r.get('title') or ''),
            'month': month,
        })
    with open(os.path.join(ROOT, '_data', 'nav.json'), 'w', encoding='utf-8') as f:
        json.dump({'years': groups, 'total': len(eligible)},
                  f, ensure_ascii=False, indent=1)
    return groups


MONTH_ABBR = ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec')

def lane_categories():
    """The categories _data/lanes.yml puts on a line. Read with a regex like the
    other repo-side files, so the script keeps needing nothing but the stdlib."""
    path = os.path.join(ROOT, '_data', 'lanes.yml')
    of = open(path, encoding='utf-8').read().split('\nof:', 1)[-1]
    return {m.strip().upper() for m in re.findall(r'^\s+([^#:\n]+):\s*\w+\s*$', of, re.M)}


def write_work_list(eligible, year_of):
    """What /work/ lists: every entry with its category, newest month first.

    Separate from nav.json because the drawer keeps the sheet's order, which is
    also the order prev and next walk, and that is hand-set: an October talk can
    sit below a September article. /work/ prints the month beside every row, so
    there it has to read as a timeline. Posts in the same month keep the
    sheet's order, and one with no date stays with the entry above it.
    """
    known, unknown = lane_categories(), set()
    groups, last = [], 0
    for r in eligible:
        eid = r['id'].strip()
        yr = year_of.get(eid, 'Undated')
        month = (r.get('date') or '').strip().split(' ')[0][:3].title()
        cat = (r.get('category') or 'Work').strip()
        if cat.upper() not in known:
            unknown.add(cat)
        if not groups or groups[-1]['year'] != yr:
            groups.append({'year': yr, 'items': []})
            last = 12
        if month in MONTH_ABBR:
            last = MONTH_ABBR.index(month) + 1
        groups[-1]['items'].append((last, {
            'id': eid,
            'title': strip_tags(r.get('title') or ''),
            'month': month if month in MONTH_ABBR else '',
            'category': cat,
        }))
    for g in groups:
        g['items'] = [it for _, it in sorted(g['items'], key=lambda t: -t[0])]
    for cat in sorted(unknown):
        print(f'  warning: category "{cat}" is not in _data/lanes.yml; /work/ files it under work')
    with open(os.path.join(ROOT, '_data', 'work_list.json'), 'w', encoding='utf-8') as f:
        json.dump({'years': groups}, f, ensure_ascii=False, indent=1)
    return groups


# the categories that mean somebody else interviewed or quoted him
PRESS_CATEGORIES = ('INTERVIEW', 'QUOTE', 'PODCAST')


def write_press_list(eligible):
    """What /press/ lists: _data/press.json with each post's month filled in
    from the sheet, plus any interview, quote or podcast row that file does not
    mention yet, so a new one shows up without anybody editing it."""
    with open(os.path.join(ROOT, '_data', 'press.json'), encoding='utf-8') as f:
        groups = json.load(f)['groups']
    rows = {r['id'].strip(): r for r in eligible}
    listed = {it['id'] for g in groups for it in g['items'] if 'id' in it}

    def when(label):
        words = (label or '').split()
        if len(words) == 2 and words[0][:3].title() in MONTH_ABBR and words[1].isdigit():
            return int(words[1]), MONTH_ABBR.index(words[0][:3].title()) + 1
        return None

    for eid, r in rows.items():
        if eid in listed or (r.get('category') or '').strip().upper() not in PRESS_CATEGORIES:
            continue
        host = (r.get('link') or '').split('//')[-1].split('/')[0].lower()
        host = host[4:] if host.startswith('www.') else host
        groups[0]['items'].append({'id': eid, 'outlet': OUTLETS.get(host, (host, ''))[0],
                                   'line': strip_tags(r.get('title') or '')})
        print(f'  press: {eid} added by its category; give it a line in _data/press.json if it needs one')

    for g in groups:
        kept = []
        for it in g['items']:
            if 'id' in it and it['id'] not in rows:
                print(f"  warning: _data/press.json lists {it['id']}, which is not a post; left out")
                continue
            ym = when(it.get('date') or rows.get(it.get('id'), {}).get('date'))
            if not ym:
                print(f"  warning: no usable date for {it.get('id') or it['url']} on /press/; left out")
                continue
            extra = {}
            if 'id' in it:
                # the post's own outside link, so a featured logo can open the
                # article itself; posts with none keep pointing at their page
                link = (rows[it['id']].get('link') or '').strip()
                if not blank(link) and link.startswith('http') and 'jtubert.com' not in link.split('/')[2]:
                    extra['source'] = link
            kept.append((ym, {**it, **extra, 'date': f'{MONTH_ABBR[ym[1] - 1]} {ym[0]}',
                              'iso': f'{ym[0]}-{ym[1]:02d}'}))
        g['items'] = [it for _, it in sorted(kept, key=lambda t: t[0], reverse=True)]
    with open(os.path.join(ROOT, '_data', 'press_list.json'), 'w', encoding='utf-8') as f:
        json.dump({'groups': groups}, f, ensure_ascii=False, indent=1)
        f.write('\n')


def write_featured(items):
    """Emitted as JSON, which Jekyll reads as data the same as YAML, so titles
    and blurbs carrying quotes need no escaping dance."""
    with open(os.path.join(ROOT, '_data', 'featured.json'), 'w', encoding='utf-8') as f:
        json.dump({'items': items}, f, ensure_ascii=False, indent=2)
    stale = os.path.join(ROOT, '_data', 'featured.yml')
    if os.path.exists(stale):
        os.remove(stale)
    return [i['id'] for i in items]


def write_year_index(eligible, featured):
    """Year label per entry plus a count per year, written for the /work/ index.

    Doing it here rather than in Liquid because one entry has no date and has
    to inherit the year of the entry above it - and a heading whose count
    disagrees with the rows beneath it is worse than no count at all.
    """
    order, counts, label = [], {}, {}
    current = ''
    for r in eligible:
        eid = r['id'].strip()
        skip = eid in featured
        date = (r.get('date') or '').strip()
        yr = date.split()[-1] if date and date.split()[-1].isdigit() else ''
        if yr:
            current = yr
        year = current or 'Undated'
        label[eid] = year
        if skip:
            continue
        if year not in counts:
            counts[year] = 0
            order.append(year)
        counts[year] += 1
    out = os.path.join(ROOT, '_data', 'years.yml')
    with open(out, 'w', encoding='utf-8') as f:
        f.write('# Generated by tools/generate-entry-pages.py - do not edit.\n')
        f.write('# Year each entry belongs to, and how many fall in each year.\n')
        f.write('order:\n')
        for y in order:
            f.write(f'  - "{y}"\n')
        f.write('counts:\n')
        for y in order:
            f.write(f'  "{y}": {counts[y]}\n')
        f.write('entry:\n')
        for eid, y in label.items():
            f.write(f'  "{eid}": "{y}"\n')
    return order, counts, label

def load_body(eid):
    """Long-form page content, if written. Markdown, one file per entry.
    Lives in the repo rather than the sheet: 150-300 words does not belong
    in a spreadsheet cell, and `npm run download` would overwrite it."""
    path = os.path.join(BODIES, eid + '.md')
    if not os.path.exists(path):
        return ''
    return open(path, encoding='utf-8').read().strip()

def strip_tags(text):
    """Titles occasionally carry markup (a <br> used for the story layout).
    It renders as a line break in the H1 but leaks literally into <title>
    and og:title, so metadata gets a plain-text version."""
    return ' '.join(re.sub(r'<[^>]+>', ' ', text or '').split())

def on_disk(path):
    """Asset paths may carry a cache-busting query (assets/x.gif?v=1); the
    file on disk has no query, so strip it before testing existence."""
    if not path or path.strip() in ('', 'N/A'):
        return False
    return os.path.exists(os.path.join(ROOT, path.split('?', 1)[0].split('#', 1)[0]))

VIDEO_HOSTS = ('youtube.com', 'youtu.be', 'vimeo.com', 'instagram.com')

# A broadcaster's own page for a segment. The piece there is watched, not read,
# so the category's usual "Read the ..." verb is wrong however the sheet
# classifies it. Kept apart from VIDEO_HOSTS, which are video sites outright.
BROADCAST_HOSTS = ('telemundo47.com',)

# Proper brand names per host, with the preposition that reads correctly:
# "in" for publications, "on" for platforms.
OUTLETS = {
    'adage.com':                ('Ad Age', 'in'),
    'adweek.com':               ('Adweek', 'in'),
    'campaignlive.com':         ('Campaign', 'in'),
    'forbes.com':               ('Forbes', 'in'),
    'adlatina.com':             ('Adlatina', 'in'),
    'latinspots.com':           ('Latinspots', 'in'),
    'lanacion.com.ar':          ('La Nación', 'in'),
    'commarts.com':             ('Communication Arts', 'in'),
    'cioapplications.com':      ('CIO Applications', 'in'),
    'musebyclios.com':          ('Muse by Clios', 'in'),
    'dailydooh.com':            ('DailyDOOH', 'in'),
    'afrotech.com':             ('AfroTech', 'in'),
    'spectrumnoticias.com':     ('Spectrum Noticias', 'on'),
    'telemundo47.com':          ('Telemundo', 'on'),
    'youtube.com':              ('YouTube', 'on'),
    'youtu.be':                 ('YouTube', 'on'),
    'instagram.com':            ('Instagram', 'on'),
    'linkedin.com':             ('LinkedIn', 'on'),
    'jtubert.medium.com':       ('Medium', 'on'),
    'amazon.com':               ('Amazon', 'on'),
    'roblox.com':               ('Roblox', 'on'),
    'huggingface.co':           ('Hugging Face', 'on'),
    'business.google.com':      ('Google', 'on'),
    'thinkwithgoogle.com':      ('Google', 'on'),
    'webbyawards.com':          ('the Webby Awards', 'on'),
    'winners.webbyawards.com':  ('the Webby Awards', 'on'),
    'iadas.net':                ('IADAS', 'on'),
    'thefwa.com':               ('The FWA', 'on'),
    'aicpawards.awardcore.com': ('the AICP Awards', 'on'),
    'aw.certmetrics.com':       ('AWS', 'on'),
    'elojodeiberoamerica.com':  ('El Ojo', 'on'),
    'live.mirren.com':          ('Mirren Live', 'on'),
}

VERBS = {
    'ARTICLE': 'Read the article', 'INTERVIEW': 'Read the interview',
    'QUOTE': 'Read the article', 'PANELIST': 'Read the article',
    'BOOK': 'Buy the book', 'GAME': 'Play the game',
    'CERTIFICATION': 'View the certification',
}

# Some destinations are not articles at all - a jury listing, an awards
# winners page, a social post, an event agenda. Matched on host (and path
# where the host serves more than one kind of thing) before the category
# fallback, because "Read the article in X" is wrong for all of these.
DESTINATION_RULES = [
    ('linkedin.com',              None,          'See the post on LinkedIn'),
    ('jtubert.medium.com',        None,          'Read the post on Medium'),
    ('winners.webbyawards.com',   None,          'See the award on the Webby Awards'),
    ('webbyawards.com',           None,          'See the award on the Webby Awards'),
    ('thefwa.com',                'jury',        'See the jury on The FWA'),
    ('iadas.net',                 'bio',         'View the profile on IADAS'),
    ('aicpawards.awardcore.com',  None,          'See the AICP Awards'),
    ('live.mirren.com',           'agenda',      'See the agenda on Mirren Live'),
    ('thelatinoaisummit.org',     None,          'See the Latino AI Summit'),
    ('docs.google.com',           'presentation', 'See the slides'),
    ('elojodeiberoamerica.com',   'jurados',     'See the jury on El Ojo'),
    ('elojodeiberoamerica.com',   None,          'See the session on El Ojo'),
    ('business.google.com',       None,          'Read the case study on Google'),
    ('thinkwithgoogle.com',       None,          'Read the case study on Google'),
    ('aw.certmetrics.com',        None,          'Verify the certification on AWS'),
    ('roblox.com',                None,          'Play the game on Roblox'),
    ('amazon.com',                None,          'Buy the book on Amazon'),
]

def cta_label(link, category, override=''):
    """Name the destination, and describe what it actually is.
    A `cta` column on the sheet overrides everything."""
    if override and override.strip() and override.strip() != 'N/A':
        return override.strip()
    host = link.split('//')[-1].split('/')[0].lower()
    bare = host[4:] if host.startswith('www.') else host
    path = '/' + '/'.join(link.split('//')[-1].split('/')[1:])
    for h, needle, label in DESTINATION_RULES:
        if bare == h and (needle is None or needle in path.lower()):
            return label
    name, prep = OUTLETS.get(bare, (None, 'on'))
    cat = (category or '').upper()
    if any(v in bare for v in VIDEO_HOSTS):
        verb = 'Watch'
    elif any(v in bare for v in BROADCAST_HOSTS):
        verb = VERBS.get(cat, 'Watch').replace('Read the', 'Watch the')
    else:
        verb = VERBS.get(cat, 'Read more')
    if not name:
        return verb
    if verb == 'Watch':
        return f'Watch {prep} {name}'
    if verb == 'Read more':
        verb = 'Read the article' if prep == 'in' else 'Read'
    return f'{verb} {prep} {name}'

def load_summaries():
    """Fallback summaries kept in the repo, since `npm run download`
    overwrites stories.csv from the Google Sheet."""
    path = os.path.join(ROOT, '_data', 'summaries.yml')
    out = {}
    if not os.path.exists(path):
        return out
    for line in open(path, encoding='utf-8'):
        line = line.strip()
        if not line or line.startswith('#') or ':' not in line:
            continue
        k, v = line.split(':', 1)
        v = v.strip()
        if v.startswith('"') and v.endswith('"'):
            v = v[1:-1].replace('\\"', '"').replace('\\\\', '\\')
        out[k.strip()] = v
    return out

SUMMARIES = load_summaries()

def pick_summary(eid, row, title, cat, date_label):
    """Sheet column wins, then the repo file, then a generated fallback."""
    col = (row.get('summary') or row.get('description') or '').strip()
    if col and col != 'N/A':
        return col
    if SUMMARIES.get(eid):
        return SUMMARIES[eid]
    return build_summary(title, cat, date_label)

SELECTED = load_selected()
SHORT_TITLES = load_short_titles()
MEDIA_LINKS = load_media_links()
AUDIO = load_audio()
EXTRA_IMAGES = load_extra_images()
EMBEDS = load_embeds()


def main():
    rows = [r for r in csv.DictReader(open(CSV, encoding='utf-8')) if r.get('id')]
    os.makedirs(OUT, exist_ok=True)
    write_wide_videos(rows)
    # Clear only previously generated entry pages - a stale entry must not
    # linger as a live URL - while leaving hand-written files (index.html) alone.
    for f in os.listdir(OUT):
        path = os.path.join(OUT, f)
        if f == 'index.html' or not (f.endswith('.html') or f.endswith('.md')):
            continue
        with open(path, encoding='utf-8') as fh:
            head = fh.read(400)
        if 'layout: "entry"' in head:
            os.remove(path)

    # resolve the eligible set up front: prev/next need to know the neighbours,
    # so a visitor landing on any entry from search can walk the whole collection
    eligible, skipped = [], []
    for r in rows:
        eid = (r.get('id') or '').strip()
        if eid == 'homepage':       # that's the story cover, not an entry
            continue
        if blank(r.get('title')):
            skipped.append((eid, 'no title'))
            continue
        eligible.append(r)

    written = 0
    featured_items = []
    for idx, r in enumerate(eligible):
        eid = r['id'].strip()
        title = r['title'].strip()
        prev_r = eligible[idx-1] if idx > 0 else None
        next_r = eligible[idx+1] if idx < len(eligible)-1 else None

        asset = (r.get('asset') or '').strip()
        has_asset = on_disk(asset)
        poster = (r.get('poster') or '').strip()
        mtype = (r.get('type') or 'image').strip()
        link = (r.get('link') or '').strip()
        cat = (r.get('category') or 'Work').strip()
        date_label = (r.get('date') or '').strip()

        # og:image: the entry's own art where it has some, else the story poster
        if has_asset and mtype == 'image':
            image = asset
        elif on_disk(poster):
            image = poster
        else:
            image = 'assets/story-poster-landscape.jpg'

        fm = {
            'layout': 'entry',
            'permalink': f'/work/{eid}/',
            'entry_id': eid,
            'title': title,
            'title_plain': strip_tags(title),
            'seo_title': seo_title(eid, strip_tags(title)),
            'category': cat,
            'date_label': date_label,
            'iso_date': published_date(date_label, os.path.join(ROOT, '_work_bodies', f'{eid}.md')),
            'link': '' if blank(link) else link,
            'asset': asset if has_asset else '',
            'poster': '' if blank(poster) else poster,
            'image': image,
            'media_type': mtype,
            'media_link': MEDIA_LINKS.get(eid, ('', ''))[0],
            'media_link_label': MEDIA_LINKS.get(eid, ('', ''))[1],
            'audio_file': AUDIO.get(eid, ('', ''))[0],
            'audio_label': AUDIO.get(eid, ('', ''))[1],
            'extra_image': EXTRA_IMAGES.get(eid, ('', ''))[0],
            'extra_image_alt': EXTRA_IMAGES.get(eid, ('', ''))[1],
            'embed': EMBEDS.get(eid, ('', ''))[0],
            'embed_title': EMBEDS.get(eid, ('', ''))[1],
            # the mute note describes our own autoplaying clip, not an embed
            'has_audio': 'yes' if (mtype == 'video' and has_asset
                                   and eid not in EMBEDS
                                   and has_audio(asset)) else '',
            'cta_label': cta_label(link, cat, r.get('cta') or r.get('cta_label') or ''),
            # template QUOTE means the title IS the quotation. Note `category`
            # QUOTE means something else - quoted in someone else's article.
            'is_quote': 'yes' if (r.get('template') or '').strip().upper() == 'QUOTE' else '',
            'summary': pick_summary(eid, r, title, cat, date_label),
            'sitemap_lastmod': published_date(date_label, os.path.join(ROOT, '_work_bodies', f'{eid}.md')),
            # when the written piece was last revised, not when the sheet row
            # was: a download rewrites the whole CSV, which would stamp all 49
            'last_modified_at': not_before(git_date(os.path.join(ROOT, '_work_bodies', f'{eid}.md')),
                                           published_date(date_label, os.path.join(ROOT, '_work_bodies', f'{eid}.md'))),
            'prev_id': prev_r['id'].strip() if prev_r else '',
            'prev_title': prev_r['title'].strip() if prev_r else '',
            'next_id': next_r['id'].strip() if next_r else '',
            'next_title': next_r['title'].strip() if next_r else '',
            'position': idx + 1,
            'total': len(eligible),
        }
        prose = load_body(eid)
        if eid in SELECTED:
            featured_items.append({
                'id': eid,
                'title': fm['title_plain'],
                'category': cat,
                'blurb': fm['summary'],
                'date': date_label,
            })
        fm['has_body'] = 'yes' if prose else ''
        fm['word_count'] = str(len(prose.split())) if prose else '0'
        page = '---\n' + ''.join(f'{k}: {yaml_str(v)}\n' for k, v in fm.items()) + '---\n'
        if prose:
            page += '\n' + prose + '\n'
        with open(os.path.join(OUT, f'{eid}.md'), 'w', encoding='utf-8') as fh:
            fh.write(page)
        written += 1

    # keep the order given in selected.yml rather than sheet order
    featured_items.sort(key=lambda i: SELECTED.index(i['id']))
    featured = write_featured(featured_items)
    lastmod = write_lastmod({r['id'].strip(): git_date(os.path.join(ROOT, '_work_bodies', f"{r['id'].strip()}.md"))
                             for r in eligible})
    order, counts, year_of = write_year_index(eligible, featured)
    nav = write_nav(eligible, year_of)
    write_work_list(eligible, year_of)
    write_press_list(eligible)
    print(f"generated {written} entry pages in work/")
    print(f"  featured: {featured}")
    dated = sum(1 for v in lastmod['entries'].values() if v)
    print(f"  lastmod: {dated}/{len(lastmod['entries'])} entries dated, "
          f"home {lastmod['home']}, work {lastmod['work']}, about {lastmod['about']}")
    print("  years: " + ", ".join(f"{y} ({counts[y]})" for y in order))
    for eid, why in skipped:
        print(f"  skipped {eid}: {why}")
    return 0

if __name__ == '__main__':
    sys.exit(main())
