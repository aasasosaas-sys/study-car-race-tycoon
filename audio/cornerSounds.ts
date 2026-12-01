/**
 * What a Mini 4WD sounds like in a corner (the wall-guided part), on top of the motor:
 *  - entry: the outer rollers slam into the plastic wall ("gak") — a dull plastic knock, the rollers bounce once;
 *  - along the wall: the rollers roll and scrape on the wall, a broad "shaa" with a low rumble that wobbles
 *    as the machine chatters against the wall (an on-board recording is a broad noise with a strongly
 *    wobbling low end, no clean tone);
 *  - the wall's joints: a small "kata" each time the rollers cross the seam between two track pieces (0.36 m).
 * Louder the harder the wall pushes (v² over the radius). The buffers are made once per AudioContext;
 * `renderWallHit` / `renderScrape` are pure so they can be checked offline (scripts/audio/corner-compare.ts).
 */

const PANEL = 0.36;

function rng(seed: number) {
  let r = (seed * 7919 + 17) % 233280;
  return () => (r = (r * 9301 + 49297) % 233280) / 233280;
}

/** The rollers hitting the wall: plastic knock, a weaker bounce a few ms later. Peak about 0.6. */
export function renderWallHit(sr: number, seed: number, soft = 0): Float32Array {
  const len = Math.floor(sr * 0.05);
  const d = new Float32Array(len);
  const rand = rng(seed);
  // plastic wall + bumper: low, dead quickly [Hz, level, decay s]
  const modes = [
    [420, 0.8, 0.007],
    [780, 1, 0.005],
    [1250, 0.8, 0.0035],
    [1900, 0.55, 0.0025],
    [3100, 0.3, 0.0015],
  ].map(([f, lv, tau]) => ({ f: f * (0.93 + rand() * 0.14) * (1 - soft * 0.15), lv, tau: tau * (1 - soft * 0.3), ph: rand() * 6.283 }));
  const hits = [
    { at: 0, a: 1 },
    { at: 0.005 + rand() * 0.006, a: 0.4 + rand() * 0.2 },
  ];
  for (const h of hits) {
    const o = Math.floor(h.at * sr);
    let lp = 0;
    for (let i = 0; o + i < len; i++) {
      const t = i / sr;
      let s = 0;
      for (const m of modes) s += m.lv * Math.sin(6.283 * m.f * t + m.ph) * Math.exp(-t / m.tau);
      lp += (0.35 - soft * 0.2) * (rand() * 2 - 1 - lp);
      s += lp * Math.exp(-t / 0.0007) * 2.5;
      d[o + i] += s * h.a * 0.17;
    }
  }
  const f = Math.floor(sr * 0.008);
  for (let i = 0; i < f; i++) d[len - 1 - i] *= i / f;
  return d;
}

/**
 * The rollers along the wall, as a seamless 2 s loop: bright scrape noise (1.5–6 kHz) plus a low rumble
 * (≈80–400 Hz) whose level wobbles randomly at 4–30 Hz. RMS about 0.2.
 */
export function renderScrape(sr: number, seed: number): Float32Array {
  const len = Math.floor(sr * 2);
  const d = new Float32Array(len);
  const rand = rng(seed);
  // wobble of the rumble: a sum of slow random sines with whole cycles in the loop (seamless)
  const wob = Array.from({ length: 6 }, () => ({ c: 8 + Math.floor(rand() * 52), ph: rand() * 6.283, a: 0.5 + rand() * 0.5 }));
  // three noise bands, each normalised, mixed to match the on-board recording's fairly flat, gently falling
  // spectrum: bright scrape (1.5–6 and 5–14 kHz), mid (300–1500 Hz) and the wobbling rumble (80–400 Hz)
  const band = (lo: number, hi: number) => {
    const aH = Math.exp((-2 * Math.PI * lo) / sr);
    const aL = 1 - Math.exp((-2 * Math.PI * hi) / sr);
    const out = new Float32Array(len);
    let hp = 0,
      prev = 0,
      l1 = 0,
      l2 = 0,
      sum = 0;
    for (let i = 0; i < len; i++) {
      const n = rand() * 2 - 1;
      hp = aH * (hp + n - prev);
      prev = n;
      l1 += aL * (hp - l1);
      l2 += aL * (l1 - l2);
      out[i] = l2;
      sum += l2 * l2;
    }
    const k = 1 / Math.sqrt(sum / len || 1);
    for (let i = 0; i < len; i++) out[i] *= k;
    return out;
  };
  const bright = band(1500, 6000);
  const top = band(5000, 14000);
  const mid = band(300, 1500);
  const rumble = band(80, 400);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    let w = 0;
    for (const o of wob) w += o.a * Math.sin((6.283 * o.c * i) / len + o.ph);
    const wobble = Math.max(0.1, 1 + 0.35 * w);
    d[i] = top[i] * 0.9 + bright[i] * 1.1 + mid[i] * 0.55 * (0.7 + 0.3 * wobble) + rumble[i] * 0.7 * wobble;
    sum += d[i] * d[i];
  }
  const norm = 0.2 / Math.sqrt(sum / len);
  for (let i = 0; i < len; i++) d[i] *= norm;
  // cross-fade the ends so the loop has no click
  const x = Math.floor(sr * 0.02);
  for (let i = 0; i < x; i++) {
    const k = i / x;
    d[i] = d[i] * k + d[len - x + i] * (1 - k);
  }
  return d.subarray(0, len - x);
}

interface Bufs {
  hits: AudioBuffer[];
  ticks: AudioBuffer[];
  scrape: AudioBuffer;
}
const cache = new WeakMap<BaseAudioContext, Bufs>();
function bufs(ctx: BaseAudioContext): Bufs {
  let b = cache.get(ctx);
  if (b) return b;
  const mk = (data: Float32Array) => {
    const buf = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buf.getChannelData(0).set(data);
    return buf;
  };
  b = {
    hits: [1, 2, 3, 4].map((s) => mk(renderWallHit(ctx.sampleRate, s))),
    ticks: [5, 6, 7].map((s) => mk(renderWallHit(ctx.sampleRate, s, 1))),
    scrape: mk(renderScrape(ctx.sampleRate, 3)),
  };
  cache.set(ctx, b);
  return b;
}

/** Plays the corner sounds of one machine. Call `update` every frame. */
export class CornerVoice {
  private ctx: AudioContext;
  private dest: AudioNode;
  private scrapeGain: GainNode;
  private scrapeSrc: AudioBufferSourceNode;
  private tone: BiquadFilterNode;
  private wasCorner = false;
  private lastPanel = -1;
  private hitAt = 0;

  /** `rollerSoft`: 0 plastic / aluminium … 1 rubber rings (duller, quieter scrape). */
  constructor(ctx: AudioContext, dest: AudioNode, private rollerSoft = 0) {
    this.ctx = ctx;
    this.dest = dest;
    const b = bufs(ctx);
    this.scrapeSrc = ctx.createBufferSource();
    this.scrapeSrc.buffer = b.scrape;
    this.scrapeSrc.loop = true;
    const tone = (this.tone = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 7000 - rollerSoft * 4000, Q: 0.5 }));
    this.scrapeGain = ctx.createGain();
    this.scrapeGain.gain.value = 0;
    this.scrapeSrc.connect(tone).connect(this.scrapeGain).connect(dest);
    this.scrapeSrc.start();
  }

  /** Use a generated scrape loop (public/audio/wall-scrape.m4a) instead of the synthesised one. */
  setScrape(buffer: AudioBuffer) {
    const old = this.scrapeSrc;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = 0;
    src.playbackRate.value = old.playbackRate.value;
    // start somewhere random so two machines do not scrape in unison
    src.connect(this.tone);
    src.start(0, Math.random() * buffer.duration);
    try {
      old.stop();
    } catch {
      /* not started */
    }
    old.disconnect();
    this.scrapeSrc = src;
  }

  setRollerSoft(soft: number) {
    this.rollerSoft = soft;
    this.tone.frequency.value = 7000 - soft * 4000;
  }

  private play(buf: AudioBuffer, level: number) {
    if (level < 0.02) return;
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = 0.94 + Math.random() * 0.12;
    const g = this.ctx.createGain();
    g.gain.value = level;
    s.connect(g).connect(this.dest);
    s.start();
  }

  /**
   * @param cornering the machine is on the ground in a corner (guided by the outer wall)
   * @param v speed [m/s]
   * @param radius corner radius [m] (the wall load is v²/r)
   * @param s distance along the course [m] (for the wall joints)
   */
  update(cornering: boolean, v: number, radius: number, s: number, gain = 1) {
    const t = this.ctx.currentTime;
    const lateralG = cornering ? (v * v) / Math.max(0.2, radius) / 9.81 : 0;
    const load = Math.min(1.3, lateralG / 2.5);
    const b = bufs(this.ctx);
    // entry: the rollers meet the wall
    if (cornering && !this.wasCorner && t >= this.hitAt) {
      this.play(b.hits[Math.floor(Math.random() * b.hits.length)], Math.min(1, 0.25 + v / 5) * gain * (1 - this.rollerSoft * 0.5));
      this.hitAt = t + 0.15;
    }
    this.wasCorner = cornering;
    // along the wall
    const level = cornering ? (0.15 + 0.85 * load) * Math.min(1, v / 2) * (1 - this.rollerSoft * 0.45) * gain : 0;
    this.scrapeGain.gain.setTargetAtTime(level * 0.9, t, cornering ? 0.02 : 0.05);
    this.scrapeSrc.playbackRate.setTargetAtTime(0.85 + Math.min(0.35, v / 20), t, 0.1);
    // the seams between track pieces
    const panel = Math.floor(s / PANEL);
    if (cornering && this.lastPanel >= 0 && panel !== this.lastPanel) this.play(b.ticks[panel % b.ticks.length], (0.12 + 0.3 * load) * Math.min(1, v / 3) * gain);
    this.lastPanel = cornering ? panel : -1;
  }

  dispose() {
    try {
      this.scrapeSrc.stop();
    } catch {
      /* already stopped */
    }
    this.scrapeGain.disconnect();
  }
}
