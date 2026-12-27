#!/usr/bin/env python3
"""Share pictures (1200x630) for guide articles: the article's hero (colour, emoji, title) -> site/og/<slug>.jpg.
Run with --need to only check (exit 0 if some picture is missing or outdated, 1 if all are current); needs no Pillow then."""
import glob, hashlib, json, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'site', 'og'); IDX = os.path.join(OUT, 'index.json')
PAL = ['#1E5BD8', '#7b4fe0', '#e8590c', '#0f9d76', '#d6336c', '#1098ad', '#5c7cfa', '#f08c00']

def arts():
    res = []
    for p in sorted(glob.glob(os.path.join(ROOT, 'articles', '*.md'))):
        t = open(p, encoding='utf-8').read(); m = re.match(r'^---\n([\s\S]*?)\n---\n', t)
        if not m: continue
        meta = {}
        for l in m.group(1).split('\n'):
            mm = re.match(r'^(\w+):\s*(.*)$', l)
            if mm: meta[mm.group(1)] = mm.group(2).strip().strip('"')
        if not meta.get('title'): continue
        slug = os.path.basename(p)[:-3]
        meta['emoji'] = meta.get('emoji') or '📘'
        if not re.match(r'^#[0-9a-fA-F]{6}$', meta.get('color', '')): meta['color'] = '#1E5BD8'
        meta['h'] = hashlib.sha1(('v3|' + meta['title'] + meta['emoji'] + meta['color']).encode()).hexdigest()[:12]
        res.append((slug, meta))
    return res

def todo():
    idx = json.load(open(IDX)) if os.path.exists(IDX) else {}
    return idx, [(s, m) for s, m in arts() if idx.get(s) != m['h'] or not os.path.exists(os.path.join(OUT, s + '.jpg'))]

if '--need' in sys.argv:
    sys.exit(0 if todo()[1] else 1)

from PIL import Image, ImageDraw, ImageFont, ImageFilter
MONT = os.path.join(ROOT, 'fonts', 'Montserrat.ttf')
EMO = next((f for f in ['/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf', '/usr/share/fonts/noto/NotoColorEmoji.ttf'] if os.path.exists(f)), None)
def F(sz, wt):
    f = ImageFont.truetype(MONT, sz)
    try: f.set_variation_by_axes([wt])
    except Exception: pass
    return f
def rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def emoji_img(e, size):
    if not EMO: return None
    f = ImageFont.truetype(EMO, 109)
    im = Image.new('RGBA', (160, 160), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.text((80, 80), e, font=f, embedded_color=True, anchor='mm')
    bb = im.getbbox()
    if not bb: return None
    im = im.crop(bb); r = size / max(im.size)
    return im.resize((max(1, int(im.size[0] * r)), max(1, int(im.size[1] * r))), Image.LANCZOS)
def wrap(d, text, font, maxw):
    lines, cur = [], ''
    for w in text.split():
        t = (cur + ' ' + w).strip()
        if d.textlength(t, font=font) <= maxw: cur = t
        else:
            if cur: lines.append(cur)
            cur = w
    if cur: lines.append(cur)
    return lines

def render(slug, m):
    W, H = 1200, 630; c = rgb(m['color']); c2 = tuple(int(v * .75 + 255 * .25) for v in c)
    g = Image.linear_gradient('L').rotate(90).resize((W, H))
    im = Image.composite(Image.new('RGB', (W, H), c2), Image.new('RGB', (W, H), c), g)
    ov = Image.new('RGBA', (W, H), (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    od.ellipse((W - 330, -200, W + 170, 300), fill=(255, 255, 255, 34)); od.ellipse((-160, H - 150, 200, H + 210), fill=(255, 255, 255, 20))
    im = Image.alpha_composite(im.convert('RGBA'), ov); d = ImageDraw.Draw(im)
    x = 72
    d.text((x, 60), 'ПОЛЕЗНОЕ · ГИД', font=F(26, 800), fill=(255, 255, 255, 215))
    e = emoji_img(m['emoji'], 120)
    y = 112
    if e: im.alpha_composite(e, (x, y)); y += e.size[1] + 26
    title = m['title']
    for sz in (62, 56, 50, 45, 40):
        f = F(sz, 800); lines = wrap(d, title, f, W - 2 * x)
        if len(lines) * sz * 1.18 <= H - y - 110: break
    lines = lines[:4]
    for l in lines: d.text((x, y), l, font=f, fill='white'); y += int(sz * 1.18)
    # footer: logo + site
    logo = os.path.join(ROOT, 'site', 'pics', 'icon-192.png')
    fy = H - 84
    if os.path.exists(logo):
        lg = Image.open(logo).convert('RGBA').resize((52, 52), Image.LANCZOS)
        mk = Image.new('L', lg.size, 0); ImageDraw.Draw(mk).rounded_rectangle((0, 0, 51, 51), 12, fill=255)
        im.paste(lg, (x, fy), mk)
    d.text((x + 66, fy + 26), 'Philly Pulse', font=F(30, 800), fill='white', anchor='lm')
    d.text((W - x, fy + 26), 'phillypulse.app', font=F(28, 700), fill=(255, 255, 255, 225), anchor='rm')
    im.convert('RGB').save(os.path.join(OUT, slug + '.jpg'), quality=88)

os.makedirs(OUT, exist_ok=True)
idx, need = todo()
for s, m in need:
    render(s, m); idx[s] = m['h']; print('og:', s)
json.dump(idx, open(IDX, 'w'), ensure_ascii=False, indent=0)
print('og pictures made:', len(need))
