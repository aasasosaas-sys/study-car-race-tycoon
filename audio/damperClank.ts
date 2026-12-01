/**
 * The mass damper clack: a metal weight slamming down its bolt onto the stop. Synthesised (modal):
 *  - a hard click (the metal-on-metal contact),
 *  - a few inharmonic ringing modes of the weight (bell-like, short — the stop deadens it),
 *  - a low knock of the chassis/bumper taking the hit,
 *  - the two weights of a set land a few ms apart, slightly detuned (the "ka-chak").
 * Heavier weights ring lower and longer; the ball-link block is duller. Buffers are made once per voice.
 */
import { getPart } from "../game/parts/catalog";
import { damperKind } from "../game/parts/dampers";

export interface DamperVoice {
  /** fundamental of the ringing [Hz] */
  pitch: number;
  /** ring time constant [s] */
  ring: number;
  /** low knock level 0..1 */
  knock: number;
  /** brightness of the click 0..1 */
  click: number;
}

export function damperVoice(id: string | undefined): DamperVoice | null {
  const p = getPart(id ?? "");
  if (!p || p.category !== "damper") return null;
  const kind = damperKind(p.id);
  if (kind === "none" || kind === "slide" || kind === "fixed") return null;
  const g = p.massKg * 1000;
  // heavier weight → lower and longer; brass (light sets) rings brighter than steel blocks
  const pitch = 3600 / Math.sqrt(Math.max(3, g) / 4);
  return {
    pitch,
    ring: kind === "ball" ? 0.035 : 0.05 + g * 0.004,
    knock: Math.min(1, 0.35 + g / 20),
    click: kind === "ball" ? 0.4 : 0.8,
  };
}

// inharmonic partials of a short thick metal cylinder (ratios), their levels and decay scales
const MODES = [
  [1, 1, 1],
  [1.58, 0.7, 0.8],
  [2.37, 0.55, 0.6],
  [3.41, 0.35, 0.45],
  [4.62, 0.22, 0.35],
];

const cache = new WeakMap<AudioContext, Map<string, AudioBuffer[]>>();

function render(ctx: AudioContext, v: DamperVoice, seed: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * (0.03 + v.ring * 5));
  const buf = ctx.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  let rnd = seed * 9301 + 49297;
  const rand = () => ((rnd = (rnd * 9301 + 49297) % 233280) / 233280) * 2 - 1;
  // two weights: the second lands 2–6 ms later, detuned a little
  const hits = [
    { at: 0, det: 1, lvl: 1 },
    { at: 0.002 + ((seed * 0.37) % 1) * 0.004, det: 1.03 + ((seed * 0.61) % 1) * 0.04, lvl: 0.75 },
  ];
  for (const h of hits) {
    const o = Math.floor(h.at * sr);
    for (let i = 0; o + i < len; i++) {
      const t = i / sr;
      let s = 0;
      for (const [r, a, k] of MODES) s += a * Math.sin(2 * Math.PI * v.pitch * h.det * r * t + r) * Math.exp(-t / (v.ring * k));
      // click: very short bright noise burst
      s += v.click * rand() * Math.exp(-t / 0.0012) * 1.4;
      // knock of the chassis: low, quickly damped
      s += v.knock * Math.sin(2 * Math.PI * 230 * t) * Math.exp(-t / 0.012) * 0.9;
      d[o + i] += s * h.lvl * 0.28;
    }
  }
  // fade in over 0.2 ms (no DC click)
  for (let i = 0; i < Math.min(len, 10); i++) d[i] *= i / 10;
  return buf;
}

function buffers(ctx: AudioContext, v: DamperVoice): AudioBuffer[] {
  let m = cache.get(ctx);
  if (!m) cache.set(ctx, (m = new Map()));
  const key = `${v.pitch.toFixed(0)}|${v.ring}|${v.knock}|${v.click}`;
  let list = m.get(key);
  if (!list) m.set(key, (list = [1, 2, 3, 4].map((s) => render(ctx, v, s))));
  return list;
}

/** Plays one clack. `hitSpeed` is the weight's speed into the stop [m/s]. */
export function playClank(ctx: AudioContext, dest: AudioNode, v: DamperVoice, hitSpeed: number, gain = 1) {
  const level = Math.min(1, Math.max(0, (hitSpeed - 0.03) / 0.35)) ** 0.8 * gain;
  if (level < 0.03) return;
  const list = buffers(ctx, v);
  const s = ctx.createBufferSource();
  s.buffer = list[Math.floor(Math.random() * list.length)];
  // a harder hit is a touch brighter
  s.playbackRate.value = 0.96 + Math.random() * 0.06 + Math.min(0.05, hitSpeed * 0.05);
  const g = ctx.createGain();
  g.gain.value = level;
  s.connect(g).connect(dest);
  s.start();
}
