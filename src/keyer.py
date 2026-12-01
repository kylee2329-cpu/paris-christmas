#!/usr/bin/env python3
"""Chroma-key magenta-background character art into clean transparent PNGs.

Usage: python3 keyer.py raw.png out.png [--preview]
"""
import sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage

KEY = (246.0, 3.0, 249.0)   # measured flat magenta of the generated plates


def key_image(path, out_path):
    src = Image.open(path).convert("RGB")
    im = np.asarray(src).astype(np.float32)
    h, w, _ = im.shape
    r, g, b = im[..., 0], im[..., 1], im[..., 2]

    # --- 1. matte from magenta-ness: k = min(r,b) - g  (pure key ~ 243, character ~ <0)
    k = np.minimum(r, b) - g
    K_HI = 235.0     # fully background
    K_LO = 90.0      # fully foreground
    alpha = (K_HI - k) / (K_HI - K_LO)
    alpha = np.clip(alpha, 0.0, 1.0)
    # sharpen the ramp a touch so fair edges stay crisp
    alpha = np.clip((alpha - 0.06) / 0.88, 0.0, 1.0)

    # --- 2. keep only the big central blobs, drop magenta speckle / noise
    mask = alpha > 0.35
    lab, n = ndimage.label(mask)
    if n > 0:
        sizes = ndimage.sum(mask, lab, range(1, n + 1))
        keep = np.zeros(n + 1, bool)
        biggest = int(np.argmax(sizes)) + 1
        thresh = max(400, sizes.max() * 0.02)
        for i, s in enumerate(sizes, start=1):
            if s >= thresh or i == biggest:
                keep[i] = True
        solid = keep[lab]
        alpha = np.where(solid, alpha, 0.0)

    # --- 3. fill only tiny interior holes (never large enclosed gaps such as
    #        the triangle between a coat, a leash and a dog)
    bgm = alpha <= 0.5
    lab2, n2 = ndimage.label(bgm)
    if n2:
        border = set(np.unique(np.concatenate([lab2[0, :], lab2[-1, :], lab2[:, 0], lab2[:, -1]])))
        sizes2 = ndimage.sum(bgm, lab2, range(1, n2 + 1))
        holes = [i for i, s in enumerate(sizes2, start=1) if i not in border and 0 < s < 400]
        if holes:
            fillmask = np.isin(lab2, holes)
            alpha = np.maximum(alpha, fillmask.astype(np.float32) * 0.98)

    # --- 4. color decontamination: F = (obs - (1-a) * key) / a
    a3 = alpha[..., None]
    fg = (im - (1.0 - a3) * np.array(KEY, np.float32)) / np.maximum(a3, 1e-4)
    fg = np.clip(fg, 0, 255)

    # --- 5. residual magenta despill on soft edge pixels
    edge = (alpha > 0.02) & (alpha < 0.97)
    if edge.any():
        fr, fgb, fgg = fg[..., 0], fg[..., 2], fg[..., 1]
        spill = np.maximum(0.0, np.minimum(fr, fgb) - fgg)
        amt = np.where(edge, spill * 0.55, 0.0)
        fg[..., 0] -= amt
        fg[..., 2] -= amt

    # --- 5b. pixels whose recovered colour is still magenta-tinted are key
    # contamination on a wisp (hair, fur, scarf fringe). Neutralise and fade them.
    mag = np.minimum(fg[..., 0], fg[..., 2]) - fg[..., 1]
    strong = mag > 45
    if strong.any():
        ex = np.where(strong, mag * 0.9, 0.0)
        fg[..., 0] -= ex
        fg[..., 2] -= ex
        fg[..., 1] += np.where(strong, mag * 0.12, 0.0)
        alpha = np.where(strong, alpha * 0.40, alpha)
    soft = (mag > 18) & ~strong
    if soft.any():
        ex = np.where(soft, mag * 0.6, 0.0)
        fg[..., 0] -= ex
        fg[..., 2] -= ex

    # --- 6. erode a hair (kills the pale rim) then feather
    a_img = Image.fromarray((alpha * 255).astype(np.uint8))
    a_img = a_img.filter(ImageFilter.MinFilter(3))
    a_img = a_img.filter(ImageFilter.GaussianBlur(0.8))
    alpha2 = np.asarray(a_img).astype(np.float32) / 255.0
    # feather regains softness at the outline without a hard step
    alpha2 = np.clip(alpha2 * 1.06, 0, 1)

    rgba = np.dstack([fg, alpha2 * 255.0]).astype(np.uint8)
    rgba[alpha2 < 0.02, 0:3] = 0          # 투명 픽셀의 색 번짐 방지
    out = Image.fromarray(rgba, "RGBA").convert("RGBA")
    out = out.crop(out.getbbox())
    out.save(out_path)
    return out


if __name__ == "__main__":
    src, dst = sys.argv[1], sys.argv[2]
    im = key_image(src, dst)
    print(dst, im.size)
