#!/usr/bin/env python3
"""
The pictures on /work/: a large card for each featured entry and a small
thumbnail for every row of the list.

  assets/thumbs/cards/<id>.jpg   960x640, the entries in _data/featured.json
  assets/thumbs/list/<id>.jpg    288x192, every entry in _data/work_list.json

Both of those files are written by the page generator, so run it first.

Images are cropped; videos use their poster, or a frame pulled with ffmpeg when
the poster is missing or nearly blank. Skips work already done, so re-running is
cheap - only new or changed assets are processed.

_data/thumbs.json records which source produced each file. The page reads it
too: an entry that is not in it gets the logo instead of a broken image.
"""
import hashlib
import csv, glob, json, os, re, shutil, subprocess, sys

# `python3` resolves to a different interpreter depending on which shell runs
# this - homebrew's has no Pillow, miniforge's does. Rather than pin a path in
# package.json, find one that works and hand off to it.
try:
    from PIL import Image, ImageOps, ImageStat
except ModuleNotFoundError:
    if os.environ.get('_THUMBS_REEXEC'):
        sys.exit('thumbs: no python3 with Pillow found. pip install Pillow')
    for cand in ('/opt/homebrew/Caskroom/miniforge/base/bin/python3',
                 '/usr/local/bin/python3', '/opt/homebrew/bin/python3',
                 '/usr/bin/python3', shutil.which('python3')):
        if not cand or not os.path.exists(cand):
            continue
        if subprocess.run([cand, '-c', 'import PIL'], capture_output=True).returncode == 0:
            os.environ['_THUMBS_REEXEC'] = '1'
            os.execv(cand, [cand] + sys.argv)
    sys.exit('thumbs: no python3 with Pillow found. pip install Pillow')

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT  = os.path.join(ROOT, 'assets', 'thumbs')
MANIFEST = os.path.join(ROOT, '_data', 'thumbs.json')
CARD = (960, 640)    # up to 395 CSS px wide on a desktop
LIST = (288, 192)    # 96 CSS px wide; 288 covers a 3x screen
MAX_BYTES = {CARD: 130000, LIST: 16000}
HAND = os.path.join(ROOT, 'assets', 'thumbs-src')   # hand-made card art wins
FALLBACK = 'assets/story-poster-landscape.jpg'
VIDEO = ('.mp4', '.mov', '.webm')


def detail(im):
    """Spatial variation per channel. A blank or single-colour frame scores
    near zero; note that a solid cyan scores HIGH if you measure across
    channels instead, which is how the first pass shipped a blank tile."""
    sd = ImageStat.Stat(im.convert('RGB')).stddev
    return sum(sd) / len(sd)

def best_frame(srcp, eid):
    """Sample across the clip and keep the frame with the most detail.
    Grabbing a fixed timestamp lands on title cards and fades."""
    dur = 0.0
    try:
        dur = float(subprocess.run(
            ['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
             '-of', 'csv=p=0', srcp], capture_output=True, text=True).stdout.strip())
    except Exception:
        pass
    marks = [dur * f for f in (0.15, 0.35, 0.55, 0.75)] if dur > 2 else [1.0]
    best, best_score = None, -1.0
    for i, t in enumerate(marks):
        tmp = os.path.join(OUT, f'_{eid}_{i}.png')
        try:
            subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-ss', f'{t:.2f}',
                            '-i', srcp, '-frames:v', '1', tmp], check=True)
            score = detail(Image.open(tmp))
        except Exception:
            continue
        if score > best_score:
            best, best_score = tmp, score
    return best

def clean(p):
    return (p or '').split('?')[0].split('#')[0].strip()

def exists(p):
    return p and p != 'N/A' and os.path.exists(os.path.join(ROOT, p))

def crop(im, dst, size, focus):
    """Cover-crop to size. focus is where the vertical cut falls: 0 keeps the
    top, 1 the bottom. Transparent art is laid on white first, or JPEG turns
    the clear parts black."""
    im = ImageOps.exif_transpose(im).convert('RGBA')
    flat = Image.new('RGBA', im.size, 'white')
    flat.alpha_composite(im)
    im = ImageOps.fit(flat.convert('RGB'), size, Image.LANCZOS, centering=(0.5, focus))
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    for q in range(84, 40, -6):
        im.save(dst, 'JPEG', quality=q, optimize=True, progressive=True)
        if os.path.getsize(dst) < MAX_BYTES[size]:
            break

def load_focus():
    """_data/thumb_focus.yml: entry id to vertical crop, for the list."""
    path = os.path.join(ROOT, '_data', 'thumb_focus.yml')
    if not os.path.exists(path):
        return {}
    return {k: float(v) for k, v in
            re.findall(r'^([\w-]+):\s*([\d.]+)\s*$', open(path, encoding='utf-8').read(), re.M)}

def digest(path):
    """Content hash, not mtime: a fresh clone gives every file a new mtime,
    which would rebuild and re-commit every picture for nothing."""
    h = hashlib.sha1()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()[:12]

def pick_source(row, eid, hand):
    asset, poster = clean(row.get('asset')), clean(row.get('poster'))
    if hand:
        for ext in ('.png', '.jpg', '.jpeg', '.webp'):
            cand = os.path.join('assets', 'thumbs-src', eid + ext)
            if exists(cand):
                return cand
    if row.get('type') == 'image' and exists(asset):
        return asset
    if exists(poster):
        return poster
    if exists(asset):
        return asset                            # a video with no poster
    # a quote has no art; use what the page generator gives it as og:image
    return FALLBACK if exists(FALLBACK) else None

def draw(row, eid, src, dst, size, focus):
    srcp = os.path.join(ROOT, src)
    asset = clean(row.get('asset'))
    try:
        if src.lower().endswith(VIDEO):
            crop(Image.open(best_frame(srcp, eid)), dst, size, focus)
            return
        crop(Image.open(srcp), dst, size, focus)
        # A poster is preferred, but some are a title card or a fade. If the
        # result carries almost no detail and there is a video behind it, pull a
        # real frame instead.
        if not src.startswith('assets/thumbs-src') and exists(asset) \
           and asset.lower().endswith(VIDEO) and detail(Image.open(dst)) < 20:
            frame = best_frame(os.path.join(ROOT, asset), eid)
            if frame and detail(Image.open(frame)) > detail(Image.open(dst)):
                crop(Image.open(frame), dst, size, focus)
    finally:
        for t in glob.glob(os.path.join(OUT, f'_{eid}_*.png')):
            os.remove(t)

def build(kind, ids, rows, size, old, hand, focus, default):
    """One set of pictures. Returns its manifest: id to [source, hash, focus]."""
    out = os.path.join(OUT, kind)
    os.makedirs(out, exist_ok=True)
    # Entries dropped from the set shouldn't leave art behind.
    for f in os.listdir(out):
        if f.endswith('.jpg') and f[:-4] not in ids:
            os.remove(os.path.join(out, f))
    new, made, skipped, nothing = {}, 0, 0, 0
    for eid in ids:
        row = rows.get(eid)
        src = pick_source(row, eid, hand) if row else None
        dst = os.path.join(out, f'{eid}.jpg')
        if not src:
            nothing += 1
            continue
        at = focus.get(eid, default)
        stamp = [src, digest(os.path.join(ROOT, src)), at]
        if os.path.exists(dst) and old.get(eid) == stamp and Image.open(dst).size == size:
            new[eid] = stamp
            skipped += 1
            continue
        try:
            draw(row, eid, src, dst, size, at)
            new[eid] = stamp
            made += 1
        except Exception as e:
            print(f'  {eid}: {e.__class__.__name__} on {src}')
            nothing += 1
    total = sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out))
    print(f'thumbs/{kind}: {made} generated, {skipped} already current, '
          f'{nothing} without art, {total//1024} KB total')
    return new

def main():
    os.makedirs(OUT, exist_ok=True)
    data = lambda n: os.path.join(ROOT, '_data', n)
    for need in ('featured.json', 'work_list.json'):
        if not os.path.exists(data(need)):
            print(f'thumbs: no _data/{need} - run generate-entry-pages.py first')
            return 1
    cards = [i['id'] for i in json.load(open(data('featured.json'), encoding='utf-8'))['items']]
    listed = [i['id'] for g in json.load(open(data('work_list.json'), encoding='utf-8'))['years']
              for i in g['items']]
    rows = {(r.get('id') or '').strip(): r
            for r in csv.DictReader(open(data('stories.csv'), encoding='utf-8'))}
    try:
        old = json.load(open(MANIFEST, encoding='utf-8'))
    except Exception:
        old = {}
    # Hand-made art is composed for the cards; the small list wants the plain
    # picture, and thumb_focus.yml is tuned for its crop.
    new = {'cards': build('cards', cards, rows, CARD, old.get('cards', {}), True, {}, 0.12),
           'list': build('list', listed, rows, LIST, old.get('list', {}), False, load_focus(), 0.4)}
    with open(MANIFEST, 'w', encoding='utf-8') as f:
        json.dump(new, f, indent=1)
    return 0

if __name__ == '__main__':
    sys.exit(main())
