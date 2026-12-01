/**
 * The mass damper rattle ("kacha-kacha"): a metal weight slapping onto its stop on the bolt.
 * Matched to a recording of real mass dampers shaken by hand:
 *  - each hit is a short, bright click (energy 3–12 kHz, gone ~20 ms after the hit), not a ringing bell;
 *  - the weight bounces on the stop: 3–8 micro-impacts about 1–1.5 ms apart, each weaker than the last;
 *  - the plastic bumper / plate under the stop: dull, quickly dead tones (~0.85–2.6 kHz) — the user wanted
 *    it lower and more "hitting plastic" than the recording's metal ping (2026-12-02);
 *  - quieter short resonances of the metal weight and bolt (~2.7–7 kHz);
 *  - the two weights of a set land a few ms apart and are slightly detuned (the "ka-cha").
 * Heavier weights sit a little lower and ring a touch longer; the ball-link block is duller and bounces less.
 * `renderClank` is pure (no Web Audio) so it can be checked offline (scripts/audio/clank-compare.ts).
 */
import { getPart } from "../game/parts/catalog";
import { damperKind } from "../game/parts/dampers";

export interface DamperVoice {
  /** lowest resonance [Hz] */
  pitch: number;
  /** resonance time scale [s] */
  ring: number;
  /** how many micro-bounces a hit has (average) */
  bounces: number;
  /** brightness of the contact noise 0..1 */
  click: number;
}

export function damperVoice(id: string | undefined): DamperVoice | null {
  const p = getPart(id ?? "");
  if (!p || p.category !== "damper") return null;
  const kind = damperKind(p.id);
  if (kind === "none" || kind === "slide" || kind === "fixed") return null;
  const g = p.massKg * 1000;
  return {
    pitch: 2700 / Math.pow(Math.max(3, g) / 4, 0.18),
    ring: (kind === "ball" ? 0.0035 : 0.005) * Math.pow(Math.max(3, g) / 4, 0.2),
    bounces: kind === "ball" ? 2.5 : 5,
    click: kind === "ball" ? 0.45 : 1,
  };
}

// resonances of the weight / bolt: frequency ratio, level, decay scale
const MODES = [
  [1, 0.5, 1],
  [1.37, 0.45, 0.9],
  [1.86, 0.5, 0.7],
  [2.6, 0.3, 0.5],
];

// the plastic the stop sits on (bumper / plate): low, dull and dead quickly — the "kotsu" of the hit [Hz, level, decay s]
const PLASTIC = [
  [850, 0.9, 0.0028],
  [1350, 1, 0.0022],
  [1950, 0.8, 0.0017],
  [2600, 0.5, 0.0013],
];

/** One clack as raw samples (peak about 0.5). Deterministic for a seed. */
export function renderClank(sr: number, v: DamperVoice, seed: number): Float32Array {
  const len = Math.floor(sr * 0.06);
  const d = new Float32Array(len);
  let rnd = (seed * 7919 + 13) % 233280;
  const rand = () => (rnd = (rnd * 9301 + 49297) % 233280) / 233280;
  const weights = [
    { at: 0, det: 1, lvl: 1 },
    { at: 0.0015 + rand() * 0.004, det: 1.03 + rand() * 0.05, lvl: 0.7 },
  ];
  for (const w of weights) {
    // the bounce train of this weight on its stop
    const n = Math.max(2, Math.round(v.bounces * (0.6 + rand() * 0.8)));
    let t0 = w.at;
    let a = w.lvl;
    const modes = [
      ...MODES.map(([r, lv, k]) => ({ f: v.pitch * w.det * r * (0.97 + rand() * 0.06), lv, tau: v.ring * k, ph: rand() * 6.283 })),
      ...PLASTIC.map(([f, lv, tau]) => ({ f: f * (0.94 + rand() * 0.12), lv, tau, ph: rand() * 6.283 })),
    ];
    let lp = 0;
    for (let b = 0; b < n; b++) {
      const o = Math.floor(t0 * sr);
      const end = Math.min(len, o + Math.floor(sr * v.ring * 8));
      for (let i = 0; o + i < end; i++) {
        const t = i / sr;
        let s = 0;
        for (const m of modes) s += m.lv * Math.sin(6.283 * m.f * t + m.ph) * Math.exp(-t / m.tau);
        // the contact itself: a very short burst of noise
        // low-passed: plastic contact, not a metal ping
        lp += 0.3 * ((rand() * 2 - 1) - lp);
        s += v.click * lp * Math.exp(-t / 0.0005) * 3;
        d[o + i] += s * a * 0.22;
      }
      t0 += 0.0009 + rand() * 0.0007;
      a *= 0.62 + rand() * 0.2;
    }
  }
  // fade out the last 5 ms
  const f = Math.floor(sr * 0.005);
  for (let i = 0; i < f; i++) d[len - 1 - i] *= i / f;
  return d;
}

const cache = new WeakMap<AudioContext, Map<string, AudioBuffer[]>>();

function buffers(ctx: AudioContext, v: DamperVoice): AudioBuffer[] {
  let m = cache.get(ctx);
  if (!m) cache.set(ctx, (m = new Map()));
  const key = `${v.pitch.toFixed(0)}|${v.ring}|${v.bounces}|${v.click}`;
  let list = m.get(key);
  if (!list)
    m.set(
      key,
      (list = [1, 2, 3, 4, 5, 6].map((s) => {
        const data = renderClank(ctx.sampleRate, v, s);
        const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
        buf.getChannelData(0).set(data);
        return buf;
      })),
    );
  return list;
}

/**
 * Plays one clack. `hitSpeed` is the weight's speed into the stop [m/s]. `samples`: generated clacks
 * (public/audio/damper-clack-*.m4a, picked by the user by ear); they are played lower for heavier weights.
 * Without them the synthesised clack is used.
 */
export function playClank(ctx: AudioContext, dest: AudioNode, v: DamperVoice, hitSpeed: number, gain = 1, samples: AudioBuffer[] = []) {
  const level = Math.min(1, Math.max(0, (hitSpeed - 0.03) / 0.35)) ** 0.8 * gain;
  if (level < 0.03) return;
  const list = samples.length ? samples : buffers(ctx, v);
  const s = ctx.createBufferSource();
  s.buffer = list[Math.floor(Math.random() * list.length)];
  // heavier weight → lower (relative to the light set); a harder hit is a touch brighter
  const weight = samples.length ? v.pitch / 2550 : 1;
  s.playbackRate.value = weight * (0.96 + Math.random() * 0.06 + Math.min(0.05, hitSpeed * 0.05));
  const g = ctx.createGain();
  g.gain.value = level * (samples.length ? 0.55 : 1);
  s.connect(g).connect(dest);
  s.start();
}
