#!/usr/bin/env python3
"""PIL simulation of the canvas composition (for composition checks before deploy)."""
import json, math, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

LIGHTS = json.loads(open('assets/lights.js').read().split('=', 1)[1].strip().rstrip(';'))
SPR = ['monsieur', 'maman-fille', 'chien', 'mamie', 'accordeon']
WALK = [('monsieur', 0.918, 1.0, 0.14, 1), ('maman-fille', 0.962, 1.02, 0.66, -1),
        ('chien', 0.876, 0.97, 0.42, 1), ('mamie', 0.940, 0.94, 0.30, -1),
        ('accordeon', 0.898, 1.0, 0.86, -1)]


def glow(size, rgb, stops):
    g = Image.new('L', (size, size), 0)
    d = ImageDraw.Draw(g)
    cx = cy = size / 2
    for t, a in stops:
        r = t * size / 2
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=int(a * 255))
    g = g.filter(ImageFilter.GaussianBlur(size * 0.06))
    img = Image.new('RGBA', (size, size), rgb + (0,))
    img.putalpha(g)
    return img


def add_glow(base, sprite, xy, radius, alpha):
    s = sprite.resize((int(radius * 2), int(radius * 2)), Image.LANCZOS)
    a = s.getchannel('A').point(lambda v: int(v * alpha))
    s.putalpha(a)
    base.alpha_composite(s, (int(xy[0] - radius), int(xy[1] - radius)))


def render(scene_key, out, W=1600, H=900, seed=7):
    d = LIGHTS[scene_key]
    bg = Image.open('assets/bg-wide.jpg' if scene_key == 'wide' else 'assets/bg-portrait.jpg').convert('RGB')
    iw, ih = bg.size
    sc = max(W / iw, H / ih)
    ox, oy = (W - iw * sc) / 2, (H - ih * sc) / 2
    if ih * sc > H + 0.5:
        oy = H - ih * sc
    canvas = Image.new('RGBA', (W, H), (7, 13, 28, 255))
    canvas.paste(bg.resize((int(iw * sc), int(ih * sc)), Image.LANCZOS), (int(ox), int(oy)))

    # ── lights (additive-ish)
    layers = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    warm = glow(128, (255, 226, 176), [(0.06, 1.0), (0.5, 0.32), (1.0, 0.0)])
    gold = glow(128, (255, 236, 190), [(0.05, 1.0), (0.45, 0.38), (1.0, 0.0)])
    rnd = random.Random(seed)
    for p in d['points']:
        k = p['k']
        rad = p['r'] * (1.5 if k == 'tree' else 1.6 if k == 'lamp' else 1.15) * ih * sc
        base = 0.13 if k == 'tree' else 0.16 if k == 'lamp' else 0.085
        amp = 0.26 if k == 'tree' else 0.10 if k == 'lamp' else 0.075
        a = min(0.85, (base + amp * rnd.random()) * 1.6)
        add_glow(layers, warm, (ox + p['x'] * iw * sc, oy + p['y'] * ih * sc), rad, a)
    for lp in d['lamps']:
        R = lp['r'] * ih * sc
        add_glow(layers, warm, (ox + lp['x'] * iw * sc, oy + lp['y'] * ih * sc), R, 0.55 * lp['i'])
        add_glow(layers, gold, (ox + lp['x'] * iw * sc, oy + lp['y'] * ih * sc), R * 0.34, 0.5)
    st = d['star']
    add_glow(layers, gold, (ox + st['x'] * iw * sc, oy + st['y'] * ih * sc), 0.055 * ih * sc, 0.5)
    canvas = Image.alpha_composite(canvas, layers)

    # ── smoke
    smoke = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    puff = glow(128, (220, 228, 244), [(0.1, 0.55), (0.55, 0.2), (1.0, 0.0)])
    for c in d['chimneys']:
        for i in range(5):
            t = (i / 5 + 0.35) % 1
            X = ox + (c['x'] + t * t * 0.02) * iw * sc
            Y = oy + (c['y'] - t * 0.16) * ih * sc
            R = (0.012 + t * 0.05) * c['s'] * ih * sc
            add_glow(smoke, puff, (X, Y), R, 0.22 * math.sin(t * math.pi))
    canvas = Image.alpha_composite(canvas, smoke)

    # ── walkers
    wk = d['walk']
    order = sorted(WALK, key=lambda x: x[1])
    for name, y, k, x, dr in order:
        t = max(0, min(1, (y - wk['yFar']) / (wk['yNear'] - wk['yFar'])))
        h = (wk['hFar'] + (wk['hNear'] - wk['hFar']) * t) * ih * k * sc
        sp = Image.open(f'assets/sp-{name}.webp').convert('RGBA')
        w = h * sp.width / sp.height
        sp = sp.resize((int(w), int(h)), Image.LANCZOS)
        if dr < 0:
            sp = sp.transpose(Image.FLIP_LEFT_RIGHT)
        X, Y = ox + x * iw * sc, oy + y * ih * sc
        # shadow
        sh = Image.new('RGBA', (int(w * 1.4), int(w * 0.5)), (0, 0, 0, 0))
        dd = ImageDraw.Draw(sh)
        dd.ellipse([w * 0.1, w * 0.05, w * 1.3, w * 0.45], fill=(24, 30, 58, 90))
        sh = sh.filter(ImageFilter.GaussianBlur(w * 0.06))
        canvas.alpha_composite(sh, (int(X - w * 0.7), int(Y - w * 0.2)))
        canvas.alpha_composite(sp, (int(X - w / 2), int(Y - h)))

    # ── snow
    snow = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    ds = ImageDraw.Draw(snow)
    flake = glow(64, (255, 255, 255), [(0.12, 1.0), (0.45, 0.55), (1.0, 0.0)])
    for i in range(int(W * H / 26000)):
        r = rnd.uniform(1.0, 5.2)
        x, y = rnd.uniform(0, W), rnd.uniform(0, H)
        add_glow(snow, flake, (x, y), r * 2.2, rnd.uniform(0.25, 0.75))
    canvas = Image.alpha_composite(canvas, snow)

    # ── vignette + warm grade
    vig = Image.new('L', (W, H), 0)
    dv = ImageDraw.Draw(vig)
    for i in range(30):
        t = i / 29
        m = int(min(W, H) * (0.15 + t * 0.55))
        dv.ellipse([W / 2 - m * 1.5, H / 2 - m, W / 2 + m * 1.5, H / 2 + m], fill=int(120 * (1 - t)))
    dark = Image.new('RGBA', (W, H), (4, 8, 20, 255))
    dark.putalpha(vig.filter(ImageFilter.GaussianBlur(60)))
    canvas = Image.alpha_composite(canvas, dark)
    canvas.convert('RGB').save(out, quality=92)
    print(out, canvas.size)


if __name__ == '__main__':
    render('wide', 'assets/_sim_wide.jpg', 1600, 900)
    render('portrait', 'assets/_sim_portrait.jpg', 800, 1200)
