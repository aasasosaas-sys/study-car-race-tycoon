"""
Generate the game's sound samples locally with Stable Audio Open Small (Stability AI Community
License; free local GPU, no paid API) and write public/audio/* + public/audio/samples.json.

  tools/.venv-audio/Scripts/python.exe scripts/audio/build-samples.py [--only motor-hyper] [--force]

Each sample: generate → trim/normalise → seamless loop (crossfade) or faded one-shot → AAC (.m4a,
plays on iPhone and Android) → record prompt/seed/time in assets/manifests/audio/<name>.json.
Motor/gear loops: the dominant pitch is measured and stored as the loop's reference, so the engine
pitches them correctly for any motor speed. Existing outputs are kept unless --force.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import subprocess
from pathlib import Path

import numpy as np
import torch

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "public" / "audio"
RAW = ROOT / "assets" / "source" / "audio"
MAN = ROOT / "assets" / "manifests" / "audio"
SR_OUT = 44100

COMMON = "high quality close-up studio recording, clean, no music, no voices"
MOTOR = "small electric DC brushed motor of a toy racing car spinning at {speed}, steady constant pitch, {timbre}, " + COMMON
MOTORS = {
    "standard": "smooth mellow whine",
    "atomic": "smooth bright whine",
    "torque": "deep growling whine with brush noise",
    "rev": "light airy high whine",
    "light": "clean whistling whine",
    "speed": "thin high-pitched whine",
    "power": "aggressive thick whine with crackle",
    "hyper": "screaming gritty high-revving whine",
    "sprint": "piercing screaming whine, very high revs",
    "mach": "intense dual-ended screaming whine",
}
SPEEDS = {"low": "low rpm", "mid": "medium rpm", "high": "very high rpm"}

LOOPS = {
    # name: (prompt, kind, value refs in m/s for speed-based layers)
    "gear": ("tiny plastic gears meshing inside a toy car gearbox, steady whine, " + COMMON, "pitch", None),
    "tire-standard": ("small rubber tyres rolling fast on a smooth plastic track, steady rumble, " + COMMON, "speed", 3.5),
    "tire-hard": ("small hard plastic tyres rolling fast on a plastic track, bright hiss, " + COMMON, "speed", 3.5),
    "tire-sponge": ("soft foam tyres rolling on a plastic track, soft muffled whoosh, " + COMMON, "speed", 3.5),
    "tire-large": ("large rubber tyres of a toy car rolling fast on a plastic track, deep rumble, " + COMMON, "speed", 3.5),
    "roller-plastic": ("small plastic rollers rubbing and clicking along a plastic wall, " + COMMON, "speed", 3.5),
    "roller-bearing": ("small ball bearing rollers spinning along a plastic wall, smooth whir, " + COMMON, "speed", 3.5),
    "roller-ring": ("aluminium rollers spinning against a plastic wall, metallic ringing whir, " + COMMON, "speed", 3.5),
    "washboard": ("toy car rattling fast over small bumps on a plastic track, rapid rattle, " + COMMON, "speed", 3.0),
    "brake": ("foam sponge scraping on plastic, dry continuous scrubbing, " + COMMON, "speed", 3.0),
    "ambience": ("indoor toy car racing event hall ambience, distant crowd murmur, reverberant, no music", "ambience", None),
}
ONESHOTS = {
    "land": "small plastic toy racing car landing hard on a plastic track after a jump, sharp thud and rattle, " + COMMON,
    "bump": "small plastic toy car bouncing over a bump, short light thump, " + COMMON,
    "crash": "small plastic toy racing car crashing into a plastic wall and tumbling on the floor, clattering, " + COMMON,
    "lap": "short pleasant two-tone electronic chime, clean, game ui sound",
    "pitBeep": "short soft electronic charger beep, game ui sound",
    "whoosh": "short fast air whoosh of a small object flying past, " + COMMON,
    "buzzer": "short low electronic warning buzzer, game ui sound",
}


def now():
    return dt.datetime.now().astimezone().isoformat(timespec="seconds")


def ffmpeg() -> str:
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def load_model():
    from stable_audio_tools import get_pretrained_model

    model, cfg = get_pretrained_model("stabilityai/stable-audio-open-small")
    return model.to("cuda").eval(), cfg


def generate(model, cfg, prompt: str, seconds: float, seed: int) -> np.ndarray:
    from stable_audio_tools.inference.generation import generate_diffusion_cond

    sr = cfg["sample_rate"]
    n = cfg["sample_size"]
    cond = [{"prompt": prompt, "seconds_total": seconds}]
    with torch.no_grad():
        audio = generate_diffusion_cond(model, steps=8, cfg_scale=1.0, conditioning=cond, sample_size=n, sampler_type="pingpong", device="cuda", seed=seed)
    a = audio[0].float().cpu().numpy()  # (channels, samples)
    a = a.mean(axis=0)[: int(seconds * sr)]
    return a, sr


def resample(a: np.ndarray, sr: int, to: int) -> np.ndarray:
    if sr == to:
        return a
    t_old = np.linspace(0, 1, len(a), endpoint=False)
    t_new = np.linspace(0, 1, int(len(a) * to / sr), endpoint=False)
    return np.interp(t_new, t_old, a)


def normalise(a: np.ndarray, peak=0.9) -> np.ndarray:
    a = a - a.mean()
    m = np.abs(a).max() or 1
    return a * (peak / m)


def steady_region(a: np.ndarray, sr: int, want_s=3.0) -> np.ndarray:
    """The longest stretch where the sound is on (generated clips may end early in silence),
    trimmed to its middle `want_s` seconds (skips onset and fade-out, where pitch drifts)."""
    hop = int(0.05 * sr)
    rms = np.array([np.sqrt((a[i : i + hop] ** 2).mean()) for i in range(0, len(a) - hop, hop)])
    on = rms > max(np.median(rms) * 0.4, 1e-4)
    best, cur, start, bs = 0, 0, 0, 0
    for i, v in enumerate(on):
        if v:
            if cur == 0:
                start = i
            cur += 1
            if cur > best:
                best, bs = cur, start
        else:
            cur = 0
    seg = a[bs * hop : (bs + best) * hop]
    margin = int(0.25 * sr)
    if len(seg) > 2 * margin + int(1.0 * sr):
        seg = seg[margin:-margin]
    n = int(want_s * sr)
    if len(seg) > n:
        mid = (len(seg) - n) // 2
        seg = seg[mid : mid + n]
    return seg


def make_loop(a: np.ndarray, sr: int, fade_s=0.2) -> np.ndarray:
    # keep the steady part, then crossfade the tail into the head for a seamless loop
    a = steady_region(a, sr)
    f = int(fade_s * sr)
    head, body, tail = a[:f], a[f:-f], a[-f:]
    w = np.linspace(0, 1, f)
    return np.concatenate([body, tail * (1 - w) + head * w])


def make_oneshot(a: np.ndarray, sr: int) -> np.ndarray:
    env = np.abs(a)
    thr = env.max() * 0.05
    idx = np.where(env > thr)[0]
    if len(idx):
        a = a[max(0, idx[0] - int(0.005 * sr)) : min(len(a), idx[-1] + int(0.15 * sr))]
    f = min(len(a) // 4, int(0.08 * sr))
    a[-f:] *= np.linspace(1, 0, f)
    return a


def dominant_hz(a: np.ndarray, sr: int, lo=150, hi=6000) -> float:
    seg = a[: sr * 2] * np.hanning(min(len(a), sr * 2))
    spec = np.abs(np.fft.rfft(seg))
    freqs = np.fft.rfftfreq(len(seg), 1 / sr)
    band = (freqs > lo) & (freqs < hi)
    return float(freqs[band][np.argmax(spec[band])])


def write_m4a(a: np.ndarray, sr: int, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    wav = RAW / (path.stem + ".wav")
    wav.parent.mkdir(parents=True, exist_ok=True)
    import wave

    pcm = (np.clip(a, -1, 1) * 32767).astype("<i2")
    with wave.open(str(wav), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.tobytes())
    subprocess.run([ffmpeg(), "-y", "-loglevel", "error", "-i", str(wav), "-c:a", "aac", "-b:a", "96k", str(path)], check=True)


def record(name: str, data: dict):
    MAN.mkdir(parents=True, exist_ok=True)
    data = {"name": name, "tool": "Stable Audio Open Small (local, stable-audio-tools)", "license": "Stability AI Community License", "created_at": now(), **data}
    (MAN / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--force", action="store_true")
    args = ap.parse_args()
    manifest_path = OUT / "samples.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8")) if manifest_path.exists() else {"version": 1, "motor": {}, "tire": {}, "roller": {}, "oneShots": {}}
    model, cfg = load_model()
    seed = 1000

    def todo(name):
        return (not args.only or args.only == name or name.startswith(args.only)) and (args.force or not (OUT / f"{name}.m4a").exists())

    # motors: three speeds per family, reference = commutator pitch / 3 poles
    for fam, timbre in MOTORS.items():
        files = manifest["motor"].get(fam, {"files": []})["files"]
        for sp, words in SPEEDS.items():
            name = f"motor-{fam}-{sp}"
            seed += 1
            if not todo(name):
                continue
            prompt = MOTOR.format(speed=words, timbre=timbre)
            a, sr = generate(model, cfg, prompt, 6, seed)
            a = normalise(make_loop(resample(a, sr, SR_OUT), SR_OUT))
            hz = dominant_hz(a, SR_OUT)
            write_m4a(a, SR_OUT, OUT / f"{name}.m4a")
            files = [f for f in files if f["file"] != f"{name}.m4a"] + [{"file": f"{name}.m4a", "ref": round(hz / 3, 2)}]
            record(name, {"prompt": prompt, "seed": seed, "dominant_hz": hz, "kind": "loop"})
            print(f"[ok] {name} {hz:.0f} Hz")
        # the model does not follow "low/mid/high rpm" exactly: order the loops by measured pitch and give
        # them references as a fraction of the motor's no-load speed (the engine plays each near its natural pitch)
        hz = {f["file"]: json.loads((MAN / (Path(f["file"]).stem + ".json")).read_text(encoding="utf-8"))["dominant_hz"] for f in files}
        ordered = sorted(files, key=lambda f: hz[f["file"]])
        refs = [0.3, 0.55, 0.85][: len(ordered)]
        manifest["motor"][fam] = {"files": [{"file": f["file"], "ref": r} for f, r in zip(ordered, refs)]}

    for name, (prompt, kind, ref) in LOOPS.items():
        seed += 1
        if not todo(name):
            continue
        a, sr = generate(model, cfg, prompt, 8 if kind == "ambience" else 6, seed)
        a = normalise(make_loop(resample(a, sr, SR_OUT), SR_OUT), 0.7 if kind == "ambience" else 0.9)
        write_m4a(a, SR_OUT, OUT / f"{name}.m4a")
        info = {"prompt": prompt, "seed": seed, "kind": kind}
        if kind == "pitch":
            hz = dominant_hz(a, SR_OUT, 300, 8000)
            info["dominant_hz"] = hz
            manifest["gear"] = {"files": [{"file": f"{name}.m4a", "ref": 0.7}]}
        elif kind == "speed":
            entry = {"files": [{"file": f"{name}.m4a", "ref": ref}]}
            if name.startswith("tire-"):
                manifest["tire"][name[5:]] = entry
            elif name.startswith("roller-"):
                manifest["roller"][name[7:]] = entry
            else:
                manifest[name] = entry
        else:
            manifest["ambience"] = f"{name}.m4a"
        record(name, info)
        print(f"[ok] {name}")

    for name, prompt in ONESHOTS.items():
        files = []
        for v in range(2):
            fname = f"sfx-{name}-{v + 1}"
            seed += 1
            if todo(fname):
                a, sr = generate(model, cfg, prompt, 3, seed)
                a = normalise(make_oneshot(resample(a, sr, SR_OUT), SR_OUT))
                write_m4a(a, SR_OUT, OUT / f"{fname}.m4a")
                record(fname, {"prompt": prompt, "seed": seed, "kind": "oneshot"})
                print(f"[ok] {fname}")
            files.append(f"{fname}.m4a")
        manifest["oneShots"][name] = files

    # aliases for parts that share a sound set
    for alias, src in {"low": "standard", "low-hard": "hard", "large-hard": "hard", "xl": "large"}.items():
        if src in manifest["tire"]:
            manifest["tire"][alias] = manifest["tire"][src]
    for alias, src in {"alu-ring": "ring", "2stage": "ring", "wide": "ring", "low-friction": "bearing", "plastic-19": "plastic"}.items():
        if src in manifest["roller"]:
            manifest["roller"][alias] = manifest["roller"][src]
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("manifest written")


if __name__ == "__main__":
    main()
