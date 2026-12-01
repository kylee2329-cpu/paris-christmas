#!/usr/bin/env python3
"""Extract warm light blobs (windows, lamps, tree bulbs) from a background plate."""
import json, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

def extract(path, out_json, preview_path, tree_box, max_points=200):
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(np.float32)
    H, W = a.shape[:2]
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    warm = (r > 165) & (g > 85) & (r - b > 28)
    lab, n = ndimage.label(warm)
    if n == 0:
        print("no blobs"); return
    idx = np.arange(1, n + 1)
    areas = ndimage.sum(warm, lab, idx)
    cy, cx = zip(*[c for c in ndimage.center_of_mass(warm, lab, idx)])
    pts = []
    for i, area, y, x in zip(idx, areas, cy, cx):
        if area < 12:
            continue
        ys, xs = np.where(lab == i)
        mr = float(r[ys, xs].mean()); mg = float(g[ys, xs].mean()); mb = float(b[ys, xs].mean())
        h = float(ys.max() - ys.min() + 1); w = float(xs.max() - xs.min() + 1)
        fill = area / max(1.0, h * w)
        # a lit window is compact & solid; garland/string lights are thin dashes
        kind = "dot"
        if area > 1200 and fill > 0.45 and h > 18 and w > 18:
            kind = "lamp"
        elif fill > 0.55 and area > 120 and w > 6 and h > 6:
            kind = "window"
        if tree_box[0] < x / W < tree_box[2] and tree_box[1] < y / H < tree_box[3] and kind == "dot":
            kind = "tree"
        pts.append({
            "x": round(x / W, 5), "y": round(y / H, 5),
            "r": round((area ** 0.5) / H * 0.9, 4),
            "i": round(min(1.0, (area / 900) ** 0.35), 3),
            "k": kind,
            "c": [int(mr), int(mg), int(mb)],
        })
    # keep the strongest of each kind, cap totals
    pts.sort(key=lambda p: -p["i"])
    keep, counts = [], {}
    for p in pts:
        lim = {"lamp": 12, "window": 90, "tree": 70, "dot": 60}[p["k"]]
        if counts.get(p["k"], 0) >= lim:
            continue
        counts[p["k"]] = counts.get(p["k"], 0) + 1
        keep.append(p)
    keep = keep[:max_points]
    json.dump({"w": W, "h": H, "lights": keep}, open(out_json, "w"), indent=0)
    print(out_json, len(keep), counts)
    # preview
    prev = im.copy(); d = ImageDraw.Draw(prev, "RGBA")
    for p in keep:
        x, y, rr = p["x"] * W, p["y"] * H, max(2, p["r"] * H)
        col = {"lamp": (0, 255, 255, 220), "window": (0, 255, 0, 200),
               "tree": (255, 0, 0, 220), "dot": (255, 255, 0, 200)}[p["k"]]
        d.ellipse([x - rr, y - rr, x + rr, y + rr], outline=col, width=2)
    prev.save(preview_path)

if __name__ == "__main__":
    extract("assets/bg-wide.png", "assets/lights-wide.json", "assets/_lights_wide.png",
            (0.40, 0.22, 0.60, 0.72))
    extract("assets/bg-portrait.png", "assets/lights-portrait.json", "assets/_lights_portrait.png",
            (0.33, 0.22, 0.67, 0.66))
