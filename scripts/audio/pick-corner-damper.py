"""
Build the game's wall-scrape loop and damper clacks from the candidates the user picked by ear
(assets/source/audio/candidates/, made by build-corner-damper.py). Picked 2026-12-02:
  scrape: candidates 2 and 3 (cand1, cand2) → joined with crossfades into one longer loop (less repetition)
  damper: candidates 2 and 5 (cand1, cand4) → each separate hit cut out as a one-shot

  tools/.venv-audio/Scripts/python.exe scripts/audio/pick-corner-damper.py
"""
from __future__ import annotations

import importlib.util
import json
import subprocess
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
def mod(name, file):
    spec = importlib.util.spec_from_file_location(name, HERE / file)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
bs = mod("bs", "build-samples.py")
bcd = mod("bcd", "build-corner-damper.py")
SR = bs.SR_OUT
CAND = bs.ROOT / "assets" / "source" / "audio" / "candidates"
SCRAPE = [1, 2]
CLACK = [1, 4]


def load(p: Path) -> np.ndarray:
    raw = subprocess.run([bs.ffmpeg(), "-loglevel", "error", "-i", str(p), "-f", "s16le", "-ac", "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(float) / 32768


def rms(a):
    return np.sqrt((a**2).mean()) + 1e-9


def main():
    manifest_path = bs.OUT / "samples.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    for f in bs.OUT.glob("damper-clack-*.m4a"):
        f.unlink()
    for f in bs.MAN.glob("damper-clack-*.json"):
        f.unlink()
    for f in bs.RAW.glob("damper-clack-*.wav"):
        f.unlink()

    # scrape: same loudness, join A→B→(back to A) with 0.15 s crossfades
    parts = [load(CAND / f"wall-scrape-cand{k}.m4a") for k in SCRAPE]
    parts = [p / rms(p) * 0.2 for p in parts]
    x = int(0.15 * SR)
    w = np.linspace(0, 1, x)
    a, b = parts
    joined = np.concatenate([a[:-x], a[-x:] * (1 - w) + b[:x] * w, b[x:-x]])
    loop = np.concatenate([joined[x:], b[-x:] * (1 - w) + joined[:x] * w])
    loop = bs.normalise(loop, 0.8)
    bs.write_m4a(loop, SR, bs.OUT / "wall-scrape.m4a")
    bs.record("wall-scrape", {"kind": "loop", "source": [f"candidates/wall-scrape-cand{k}.m4a" for k in SCRAPE], "picked_by": "user, by ear (candidates 2 and 3)", "prompts": [bcd.SCRAPE_PROMPTS[k % 3] for k in SCRAPE], "seeds": [5000 + k for k in SCRAPE], "seconds": round(len(loop) / SR, 2)})
    manifest["wallScrape"] = "wall-scrape.m4a"
    print(f"wall-scrape {len(loop) / SR:.1f}s")

    files = []
    for k in CLACK:
        hits = bcd.cut_clacks(load(CAND / f"damper-rattle-cand{k}.m4a"))
        hits.sort(key=lambda c: -np.abs(c).max())
        for c in hits[:5]:
            i = len(files) + 1
            name = f"damper-clack-{i}"
            bs.write_m4a(bs.normalise(c, 0.9), SR, bs.OUT / f"{name}.m4a")
            bs.record(name, {"kind": "oneshot (one hit cut from a generated rattle)", "source": f"candidates/damper-rattle-cand{k}.m4a", "picked_by": "user, by ear (candidates 2 and 5)", "prompt": bcd.CLACK_PROMPTS[k % 3], "seed": 6000 + k, **bcd.clack_stats(c)})
            files.append(f"{name}.m4a")
            print(name, bcd.clack_stats(c))
    manifest["oneShots"]["damperClack"] = files
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
