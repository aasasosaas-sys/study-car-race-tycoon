"""Review sheet: concept vs built model renders. Usage: python scripts/hy3d/review_sheet.py machine-004"""
import sys
from PIL import Image
mid = sys.argv[1]
fs = [f"assets/source/concepts/{mid}/hero.png", f"assets/source/concepts/{mid}/body-shell.png", f"assets/reviews/{mid}/after-front-quarter.png", f"assets/reviews/{mid}/after-rear-quarter.png"]
h = 280
ims = [Image.open(f).convert("RGB") for f in fs]
ims = [i.resize((int(i.width * h / i.height), h)) for i in ims]
s = Image.new("RGB", (max(ims[0].width + ims[1].width, ims[2].width + ims[3].width), h * 2))
s.paste(ims[0], (0, 0)); s.paste(ims[1], (ims[0].width, 0)); s.paste(ims[2], (0, h)); s.paste(ims[3], (ims[2].width, h))
s.save(f"assets/reviews/hy3d/{mid}.jpg", quality=82)
