"""Theme colour per machine from its transparent hero render: the most common saturated hue,
weighted by saturation. Writes game/machines/colors.ts."""
import colorsys
import glob
import os
from PIL import Image

out = {}
for p in sorted(glob.glob("public/models/machines/machine-0*/hero.webp")):
    mid = os.path.basename(os.path.dirname(p))
    im = Image.open(p).convert("RGBA")
    # body only: the upper half of the machine (rims, rollers and the blue battery sit low)
    x0, y0, x1, y1 = im.getchannel("A").point(lambda a: 255 if a > 200 else 0).getbbox()
    im = im.crop((x0, y0, x1, y0 + int((y1 - y0) * 0.5))).resize((160, 60))
    bins = [0.0] * 36
    acc = [[0.0, 0.0, 0.0] for _ in range(36)]
    for r, g, b, a in im.getdata():
        if a < 200:
            continue
        h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
        if s < 0.35 or v < 0.25:
            continue
        k = int(h * 36) % 36
        w = s * v
        bins[k] += w
        acc[k][0] += r * w; acc[k][1] += g * w; acc[k][2] += b * w
    k = max(range(36), key=lambda i: bins[i] + 0.5 * (bins[i - 1] + bins[(i + 1) % 36]))
    if bins[k] < 1:
        out[mid] = "#8a9bb5"  # mostly white / grey / black machine
        continue
    r, g, b = (c / bins[k] for c in acc[k])
    h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
    r, g, b = colorsys.hsv_to_rgb(h, max(s, 0.65), max(v, 0.85))  # bright enough for UI glow
    out[mid] = "#%02x%02x%02x" % (int(r * 255), int(g * 255), int(b * 255))

# where the render's strongest hue is not the machine's identity (yellow accents beat the green body)
OVERRIDES = {"machine-011": "#2fd87a"}
out.update(OVERRIDES)

lines = ["/** Theme colour of each machine (from its hero render; scripts/sim/machine-colors.py). */", "export const MACHINE_COLORS: Record<string, string> = {"]
lines += [f'  "{k}": "{v}",' for k, v in out.items()]
lines += ["};", ""]
open("game/machines/colors.ts", "w", encoding="utf-8").write("\n".join(lines))
print(out)
