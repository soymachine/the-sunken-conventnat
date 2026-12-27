#!/usr/bin/env python3
"""The phone's own files, made from the desk's: a lighter port, smaller sounds and the icons of the installed game.
Run it again after changing any of its sources (the test src/ui/phone-assets.test.mjs says when), and commit what it
writes. Needs Pillow and ffmpeg.

  public/ui/phone/   the port's painting (upright and lying down), the logo and the bars' wood
  public/sfx/phone/  every recording in one channel, and phone.json: which file stands for which, and of what version
  public/icon-*.png  the icons of the installed game
"""
import hashlib, json, os, subprocess
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public')
UI, SFX = os.path.join(ROOT, 'ui'), os.path.join(ROOT, 'sfx')


def sha(p):
    return hashlib.sha1(open(p, 'rb').read()).hexdigest()


def pictures():
    out = os.path.join(UI, 'phone')
    os.makedirs(out, exist_ok=True)
    port = Image.open(os.path.join(UI, 'home_bg.webp')).convert('RGB')
    w, h = port.size
    # Upright, `cover` shows a band in the middle of the painting: up to 0.7 of its height wide is plenty.
    band = int(h * 0.7)
    port.crop(((w - band) // 2, 0, (w + band) // 2, h)).save(os.path.join(out, 'home_tall.webp'), quality=70, method=6)
    port.resize((1600, round(1600 * h / w)), Image.LANCZOS).save(os.path.join(out, 'home_wide.webp'), quality=68, method=6)
    logo = Image.open(os.path.join(UI, 'home_logo.webp')).convert('RGBA')
    logo.resize((1100, round(1100 * logo.height / logo.width)), Image.LANCZOS).save(os.path.join(out, 'home_logo.webp'), quality=80, method=6)
    Image.open(os.path.join(UI, 'wood.jpg')).convert('RGB').save(os.path.join(out, 'wood.webp'), quality=62, method=6)
    icons(port, logo)


def icons(port, logo):
    """The compass and anchor of the logo, rising from the painting's sea."""
    S = 1024
    sea = port.crop((1000, 640, 1000 + 800, 640 + 800)).resize((S, S), Image.LANCZOS)
    base = Image.blend(sea, Image.new('RGB', (S, S), (9, 20, 26)), 0.42).convert('RGBA')
    glow = Image.new('L', (S, S), 0)
    ImageDraw.Draw(glow).ellipse((170, 130, 854, 814), fill=150)
    base.paste(Image.new('RGBA', (S, S), (214, 160, 74, 255)), (0, 0), glow.filter(ImageFilter.GaussianBlur(90)))
    # The disc, free of the lettering under it.
    cx, cy, r = 940, 172, 152
    disc = logo.crop((cx - r, cy - r, cx + r, cy + r))
    m = Image.new('L', (r * 8, r * 8), 0)
    ImageDraw.Draw(m).ellipse((6, 6, r * 8 - 6, r * 8 - 6), fill=255)
    m = m.resize(disc.size, Image.LANCZOS)
    clear = Image.new('RGBA', disc.size)
    disc = Image.composite(disc, clear, m)
    d = 700
    disc = disc.resize((d, d), Image.LANCZOS).filter(ImageFilter.UnsharpMask(2, 60, 2))
    at = ((S - d) // 2, 150)
    shade = Image.new('RGBA', (S, S))
    shade.paste((0, 0, 0, 170), at, disc.getchannel('A'))
    base.alpha_composite(shade.filter(ImageFilter.GaussianBlur(26)))
    base.alpha_composite(disc, at)
    # Waves over its foot.
    wave = port.crop((1080, 1230, 1080 + 640, 1230 + 300)).resize((S, 480), Image.LANCZOS).convert('RGBA')
    fade = Image.new('L', (1, 480))
    for y in range(480):
        fade.putpixel((0, y), min(255, max(0, int((y - 10) * 255 / 70))))
    wave.putalpha(fade.resize((S, 480)))
    base.alpha_composite(wave, (0, 690))
    icon = base.convert('RGB')
    for n in (192, 512):
        icon.resize((n, n), Image.LANCZOS).save(os.path.join(ROOT, f'icon-{n}.png'), optimize=True)
    icon.resize((180, 180), Image.LANCZOS).save(os.path.join(ROOT, 'icon-ios.png'), optimize=True)


def sounds():
    out = os.path.join(SFX, 'phone')
    os.makedirs(out, exist_ok=True)
    index = {}
    for f in sorted(os.listdir(SFX)):
        src = os.path.join(SFX, f)
        name, ext = os.path.splitext(f)
        if ext not in ('.mp3', '.wav'):
            continue
        # A loop cut from a wav stays one: mp3 would leave a gap at the seam on some phones.
        loop = f == 'wind.wav'
        to = name + ('.wav' if loop else '.mp3')
        how = ['-ar', '22050', '-c:a', 'pcm_s16le'] if loop else ['-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '64k']
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-map_metadata', '-1', '-vn', '-ac', '1', *how, os.path.join(out, to)], check=True)
        index[f] = {'file': 'phone/' + to, 'of': sha(src)}
    json.dump(index, open(os.path.join(SFX, 'phone.json'), 'w'), indent=1)


pictures()
sounds()
