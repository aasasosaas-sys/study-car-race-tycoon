"""Generate original sticker textures (racing numbers, stripes, bolts, flames, scales) as RGBA PNGs.

Usage: python scripts/decals/gen_decals.py   (needs Pillow; e.g. tools/.venv-triposr)
Output: public/textures/decals/<machine>-<kind>.png
All graphics are simple procedural shapes drawn here (no third-party artwork or logos).
"""

import math
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, "public", "textures", "decals")


def font(size):
    for name in (r"C:\Windows\Fonts\arialbd.ttf", r"C:\Windows\Fonts\segoeuib.ttf", "arialbd.ttf", "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default()


def rgba(c, a=255):
    return (int(c[0] * 255), int(c[1] * 255), int(c[2] * 255), a)


def number_plate(num, fg, bg, border, path, size=(512, 256)):
    im = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w, h = size
    d.rounded_rectangle([8, 8, w - 8, h - 8], radius=48, fill=rgba(bg), outline=rgba(border), width=14)
    f = font(int(h * 0.72))
    tb = d.textbbox((0, 0), num, font=f)
    d.text(((w - (tb[2] - tb[0])) / 2 - tb[0], (h - (tb[3] - tb[1])) / 2 - tb[1]), num, font=f, fill=rgba(fg))
    im.save(path)


def stripes(c1, c2, path, size=(1024, 128), n=3):
    im = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w, h = size
    band = h / (n * 2 - 1)
    for k in range(n):
        y0 = k * 2 * band
        col = c1 if k % 2 == 0 else c2
        d.polygon([(0, y0), (w - 60, y0), (w, y0 + band), (60, y0 + band)], fill=rgba(col))
    im.save(path)


def bolt(c, outline, path, size=(512, 256)):
    im = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w, h = size
    pts = [(0.02, 0.55), (0.42, 0.18), (0.40, 0.42), (0.98, 0.10), (0.58, 0.82), (0.60, 0.56), (0.02, 0.92)]
    pts = [(x * w, y * h) for x, y in pts]
    d.polygon(pts, fill=rgba(c), outline=rgba(outline))
    d.line(pts + [pts[0]], fill=rgba(outline), width=10)
    im.save(path)


def flames(c1, c2, path, size=(1024, 256)):
    im = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w, h = size
    for col, scale in ((c1, 1.0), (c2, 0.62)):
        pts = [(0, h * 0.5 - h * 0.42 * scale)]
        for k in range(7):
            x0 = w * (0.12 + k * 0.13)
            pts.append((x0 + w * 0.09, h * 0.5 - h * (0.42 - 0.05 * k) * scale))
            pts.append((x0 + w * 0.02, h * 0.5 - h * (0.16 - 0.01 * k) * scale))
        pts.append((w * 0.99, h * 0.5))
        lower = [(x, h - y) for x, y in reversed(pts)]
        d.polygon(pts + lower, fill=rgba(col))
    im.save(path)


def scales(c1, c2, path, size=(512, 256)):
    im = Image.new("RGBA", size, (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w, h = size
    r = 26
    for row in range(int(h / (r * 0.9)) + 2):
        for col in range(int(w / (r * 1.8)) + 2):
            cx = col * r * 1.8 + (row % 2) * r * 0.9
            cy = row * r * 0.9
            d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=rgba(c1), outline=rgba(c2), width=5)
    # fade edges into a lozenge so it reads as a sticker
    mask = Image.new("L", size, 0)
    ImageDraw.Draw(mask).polygon([(0, h / 2), (w * 0.15, 0), (w * 0.85, 0), (w, h / 2), (w * 0.85, h), (w * 0.15, h)], fill=255)
    im.putalpha(Image.composite(im.getchannel("A"), Image.new("L", size, 0), mask))
    im.save(path)


WHITE, BLACK = (0.95, 0.95, 0.95), (0.03, 0.03, 0.035)

DECALS = {
    "machine-002": lambda p: (number_plate("77", BLACK, WHITE, (0.8, 0.02, 0.04), p("number")), stripes(WHITE, (0.8, 0.02, 0.04), p("stripe"))),
    "machine-003": lambda p: (number_plate("37", WHITE, (0.05, 0.05, 0.06), (0.95, 0.4, 0.02), p("number")), stripes((0.95, 0.4, 0.02), BLACK, p("stripe"))),
    "machine-004": lambda p: (number_plate("07", (0.5, 0.95, 0.1), BLACK, (0.5, 0.95, 0.1), p("number")), stripes((0.5, 0.95, 0.1), BLACK, p("stripe"))),
    "machine-005": lambda p: (number_plate("27", (0.05, 0.25, 0.9), WHITE, (0.05, 0.25, 0.9), p("number")), stripes((0.05, 0.25, 0.9), WHITE, p("stripe"))),
    "machine-006": lambda p: (number_plate("06", BLACK, (1.0, 0.82, 0.05), BLACK, p("number")), bolt(BLACK, (1.0, 0.82, 0.05), p("bolt"))),
    "machine-007": lambda p: (number_plate("07", WHITE, BLACK, (0.6, 0.2, 0.95), p("number")), stripes((0.6, 0.2, 0.95), BLACK, p("stripe"))),
    "machine-008": lambda p: (number_plate("08", (0.0, 0.55, 0.75), WHITE, (0.0, 0.55, 0.75), p("number")), stripes((0.0, 0.6, 0.8), WHITE, p("stripe"))),
    "machine-009": lambda p: (number_plate("09", WHITE, BLACK, (1.0, 0.5, 0.0), p("number")), flames((1.0, 0.75, 0.05), (1.0, 0.25, 0.0), p("flames"))),
    "machine-010": lambda p: (number_plate("10", BLACK, WHITE, (1.0, 0.85, 0.05), p("number")), bolt((1.0, 0.85, 0.05), BLACK, p("bolt"))),
    "machine-011": lambda p: (number_plate("11", (0.85, 0.65, 0.15), (0.02, 0.2, 0.1), (0.85, 0.65, 0.15), p("number")), scales((0.05, 0.45, 0.2), (0.85, 0.65, 0.15), p("scales"))),
    "machine-012": lambda p: (number_plate("12", (0.75, 0.55, 0.1), WHITE, (0.75, 0.55, 0.1), p("number")), stripes((0.85, 0.62, 0.12), WHITE, p("stripe"))),
}


def main():
    os.makedirs(OUT, exist_ok=True)
    for mid, fn in DECALS.items():
        fn(lambda kind, mid=mid: os.path.join(OUT, f"{mid}-{kind}.png"))
    print("decals:", len(os.listdir(OUT)))


if __name__ == "__main__":
    main()
