"""Draw a course plan view as PNG: track width to scale, colour = height, red rings = overlaps, S = start.
   python scripts/sim/plan-png.py dump.json out.png"""
import json
import sys

from PIL import Image, ImageDraw

d = json.load(open(sys.argv[1], encoding="utf-8-sig"))
pts = d["pts"]
xs = [p[0] for p in pts]
ys = [p[1] for p in pts]
zs = [p[2] for p in pts]
pad = 0.4
minx, maxx, miny, maxy = min(xs) - pad, max(xs) + pad, min(ys) - pad, max(ys) + pad
scale = min(1400 / (maxx - minx), 900 / (maxy - miny))
W, H = int((maxx - minx) * scale), int((maxy - miny) * scale)
im = Image.new("RGB", (W, H), (16, 18, 24))
dr = ImageDraw.Draw(im)
maxz = max(0.2, max(zs))


def px(x, y):
    return ((x - minx) * scale, H - (y - miny) * scale)


def col(z):
    t = z / maxz
    return (int(60 + 195 * t), int(140 + 60 * (1 - abs(t - 0.5) * 2)), int(255 - 200 * t))


# draw low parts first so bridges are on top
order = sorted(range(len(pts) - 1), key=lambda i: zs[i])
w = max(2, int(0.115 * scale))
for i in order:
    a, b = pts[i], pts[i + 1]
    dr.line([px(a[0], a[1]), px(b[0], b[1])], fill=(30, 30, 36), width=w + 4)
    dr.line([px(a[0], a[1]), px(b[0], b[1])], fill=col(a[2]), width=w)
for h in d["hits"]:
    x, y = px(*h)
    dr.ellipse([x - 12, y - 12, x + 12, y + 12], outline=(255, 40, 40), width=3)
x, y = px(pts[0][0], pts[0][1])
dr.text((x + 6, y + 6), "S", fill=(255, 255, 255))
for i in range(0, len(pts), max(1, len(pts) // 12)):
    x, y = px(pts[i][0], pts[i][1])
    dr.text((x + 4, y - 12), f"{i * 0.02:.0f}m", fill=(200, 200, 200))
dr.text((8, 8), f"{d['name']}  lap {d['lap']:.1f} m  max height {maxz:.2f} m  overlaps {len(d['hits'])}", fill=(255, 255, 0))
im.save(sys.argv[2])
print(W, H, "overlaps", len(d["hits"]))
