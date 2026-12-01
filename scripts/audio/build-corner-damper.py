"""
Generate (Stable Audio Open Small, local GPU, free) the two sounds the user wanted as generated audio:
  - wall-scrape: the rollers scraping along the plastic wall in a corner (a loop, played by audio/cornerSounds.ts)
  - damper clacks: mass damper weights clacking onto plastic (short one-shots cut out of generated rattles)

Several candidates are generated for each and scored against measurements:
  - scrape: the band balance of the user's on-board recording (fairly flat, gently falling) and a steady level;
  - clacks: short (≈20 ms) separate hits, centred low enough to sound like plastic (≈1.5–4 kHz), not metal.
Writes public/audio/wall-scrape.m4a, public/audio/damper-clack-N.m4a and their entries in samples.json
("wallScrape", oneShots.damperClack); records prompts/seeds/scores in assets/manifests/audio/.

  tools/.venv-audio/Scripts/python.exe scripts/audio/build-corner-damper.py [--n 6]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location("bs", HERE / "build-samples.py")
bs = importlib.util.module_from_spec(spec)
spec.loader.exec_module(bs)

SR = bs.SR_OUT
COMMON = bs.COMMON

SCRAPE_PROMPTS = [
    "small plastic rollers of a toy racing car scraping and rolling fast along a plastic track wall, continuous rough scraping hiss with low rumble, " + COMMON,
    "toy car pressed against a plastic guide wall, rollers grinding along the wall, steady scraping and rattling noise, " + COMMON,
    "close-up of plastic wheels rubbing along a plastic rail at high speed, continuous dry scraping roar, " + COMMON,
]
CLACK_PROMPTS = [
    "small heavy weights rattling and clacking on a hard plastic toy car bumper, short dull plastic clacks, kacha kacha, " + COMMON,
    "plastic toy car shaken in hand, loose weights clicking against hard plastic, dry short plastic clicks, " + COMMON,
    "two small brass weights knocking on a plastic part, short hollow plastic clack sounds, rattling, " + COMMON,
]

# on-board recording, band levels relative to 0–300 Hz (dB): 300–1k, 1–3k, 3–8k, 8–16k
REF_SLOPE = np.array([-2.0, -5.0, -7.0, -9.0])
BANDS = [(0, 300), (300, 1000), (1000, 3000), (3000, 8000), (8000, 16000)]


def bands(a: np.ndarray) -> np.ndarray:
    n = 2048
    f = np.fft.rfftfreq(n, 1 / SR)
    m = np.mean([np.abs(np.fft.rfft(a[i : i + n] * np.hanning(n))) for i in range(0, len(a) - n, 512)], 0)
    return np.array([10 * np.log10((m[(f >= lo) & (f < hi)] ** 2).mean() + 1e-12) for lo, hi in BANDS])


def score_scrape(a: np.ndarray) -> tuple[float, dict]:
    b = bands(a)
    slope = b[1:] - b[0]
    hop = int(0.05 * SR)
    rms = np.array([np.sqrt((a[i : i + hop] ** 2).mean()) for i in range(0, len(a) - hop, hop)])
    steady = float(rms.std() / (rms.mean() + 1e-9))
    err = float(np.abs(slope - REF_SLOPE).mean())
    return err + 6 * max(0, steady - 0.35), {"slope": slope.round(1).tolist(), "steadiness": round(steady, 2), "slope_err": round(err, 2)}


def cut_clacks(a: np.ndarray) -> list[np.ndarray]:
    """Separate hits: onset where the 1 ms envelope jumps; 45 ms windows."""
    hop = SR // 1000
    env = np.array([np.abs(a[i : i + hop]).max() for i in range(0, len(a) - hop, hop)])
    out, last = [], -100
    for i in range(5, len(env) - 45):
        if env[i] > 0.15 * env.max() and env[i] > 3 * env[i - 5 : i].mean() + 1e-4 and i - last > 40:
            seg = a[max(0, (i - 1) * hop) : (i + 44) * hop].copy()
            seg[-int(0.008 * SR) :] *= np.linspace(1, 0, int(0.008 * SR))
            out.append(seg)
            last = i
    return out


def clack_stats(c: np.ndarray) -> dict:
    hop = SR // 1000
    env = np.array([np.abs(c[i : i + hop]).max() for i in range(0, len(c) - hop, hop)])
    pk = int(np.argmax(env))
    after = np.where(env[pk:] < env[pk] * 0.1)[0]
    decay = int(after[0]) if len(after) else len(env)
    sp = np.abs(np.fft.rfft(c * np.hanning(len(c))))
    f = np.fft.rfftfreq(len(c), 1 / SR)
    cent = float((f * sp).sum() / (sp.sum() + 1e-9))
    tail = float(np.sqrt((c[int(0.03 * SR) :] ** 2).mean()) / (np.sqrt((c[: int(0.015 * SR)] ** 2).mean()) + 1e-9))
    return {"decay_ms": decay, "centroid": round(cent), "tail": round(tail, 2)}


def clack_score(s: dict) -> float:
    # short (10–30 ms), plastic (centroid ~1.5–4 kHz), nothing ringing on after
    d = abs(s["decay_ms"] - 20) / 10
    c = 0 if 1500 <= s["centroid"] <= 4000 else min(abs(s["centroid"] - 1500), abs(s["centroid"] - 4000)) / 1000
    return d + c + 4 * s["tail"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--n", type=int, default=6, help="candidates per sound")
    args = ap.parse_args()
    model, cfg = bs.load_model()
    manifest_path = bs.OUT / "samples.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    review = bs.ROOT / "assets" / "source" / "audio" / "candidates"
    review.mkdir(parents=True, exist_ok=True)

    # --- scrape loop
    best = None
    for k in range(args.n):
        prompt = SCRAPE_PROMPTS[k % len(SCRAPE_PROMPTS)]
        seed = 5000 + k
        a, sr = bs.generate(model, cfg, prompt, 6, seed)
        a = bs.normalise(bs.make_loop(bs.resample(a, sr, SR), SR))
        sc, info = score_scrape(a)
        print(f"scrape #{k} seed {seed} score {sc:.2f} {info}")
        bs.write_m4a(a, SR, review / f"wall-scrape-cand{k}.m4a")
        if best is None or sc < best[0]:
            best = (sc, a, prompt, seed, info)
    sc, a, prompt, seed, info = best
    bs.write_m4a(a, SR, bs.OUT / "wall-scrape.m4a")
    bs.record("wall-scrape", {"prompt": prompt, "seed": seed, "kind": "loop", "score": round(sc, 2), **info, "candidates": args.n})
    manifest["wallScrape"] = "wall-scrape.m4a"
    print(f"[ok] wall-scrape seed {seed} score {sc:.2f}")

    # --- clacks
    pool = []
    for k in range(args.n):
        prompt = CLACK_PROMPTS[k % len(CLACK_PROMPTS)]
        seed = 6000 + k
        a, sr = bs.generate(model, cfg, prompt, 4, seed)
        a = bs.resample(a, sr, SR)
        a = a - a.mean()
        bs.write_m4a(bs.normalise(a), SR, review / f"damper-rattle-cand{k}.m4a")
        cl = cut_clacks(a)
        for c in cl:
            s = clack_stats(c)
            pool.append((clack_score(s), c, prompt, seed, s))
        print(f"rattle #{k} seed {seed}: {len(cl)} hits")
    pool.sort(key=lambda p: p[0])
    files = []
    for i, (sc, c, prompt, seed, s) in enumerate(pool[:6]):
        name = f"damper-clack-{i + 1}"
        bs.write_m4a(bs.normalise(c, 0.9), SR, bs.OUT / f"{name}.m4a")
        bs.record(name, {"prompt": prompt, "seed": seed, "kind": "oneshot (one hit cut from a generated rattle)", "score": round(sc, 2), **s})
        files.append(f"{name}.m4a")
        print(f"[ok] {name} {s} score {sc:.2f}")
    manifest.setdefault("oneShots", {})["damperClack"] = files
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("manifest written")


if __name__ == "__main__":
    main()
