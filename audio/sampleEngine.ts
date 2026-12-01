"use client";

/**
 * Sample-based machine sound (the approach racing games use): recorded/generated loops at a few
 * reference speeds play together; each is pitched by playbackRate = current/reference and
 * cross-faded with its neighbours (equal power), so the sound stays natural across the whole range.
 * Part character comes from which sample set is used plus per-part EQ/drive. Everything goes through
 * a 3D panner (machine position vs camera) and a convolution reverb (arena).
 *
 * Sample sets are described by /audio/samples.json (written by scripts/audio/build-samples.py).
 */
import type { SimState } from "../game/simulation/run";
import type { Section } from "../game/circuits/geometry";
import { voiceFrequencies, type SoundProfile } from "./profiles";
import type { MachineGeometry } from "./machineAudio";
import { playClank } from "./damperClank";
import { CornerVoice } from "./cornerSounds";
import { asset } from "@/lib/assetPath";

export interface LoopSet {
  /** reference value of the loop (motor/gear: fraction of the motor's no-load speed; tyres/rollers: m/s) */
  files: { file: string; ref: number }[];
}

export interface SampleManifest {
  version: number;
  motor: Record<string, LoopSet>;
  gear: LoopSet;
  tire: Record<string, LoopSet>;
  roller: Record<string, LoopSet>;
  washboard: LoopSet;
  brake: LoopSet;
  oneShots: Record<"land" | "bump" | "crash" | "lap" | "pitBeep" | "whoosh" | "buzzer", string[]> & { damperClack?: string[] };
  ambience?: string;
  /** generated loop of the rollers scraping along the wall (audio/cornerSounds.ts); synthesised if missing */
  wallScrape?: string;
}

const cache = new Map<string, Promise<AudioBuffer>>();
function load(ctx: AudioContext, file: string): Promise<AudioBuffer> {
  const url = asset(`/audio/${file}`);
  if (!cache.has(url)) cache.set(url, fetch(url).then((r) => r.arrayBuffer()).then((b) => ctx.decodeAudioData(b)));
  return cache.get(url)!;
}

let manifestP: Promise<SampleManifest | null> | null = null;
export function loadManifest(): Promise<SampleManifest | null> {
  if (!manifestP)
    manifestP = fetch(asset("/audio/samples.json"))
      .then((r) => (r.ok ? (r.json() as Promise<SampleManifest>) : null))
      .catch(() => null);
  return manifestP;
}

/** Crossfaded, pitched set of loops. */
class LoopLayer {
  private voices: { src: AudioBufferSourceNode; gain: GainNode; ref: number }[] = [];
  readonly out: GainNode;
  constructor(
    private ctx: AudioContext,
    buffers: { buffer: AudioBuffer; ref: number }[],
  ) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    buffers
      .sort((a, b) => a.ref - b.ref)
      .forEach(({ buffer, ref }) => {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        const gain = ctx.createGain();
        gain.gain.value = 0;
        src.connect(gain).connect(this.out);
        src.start(0, Math.random() * buffer.duration);
        this.voices.push({ src, gain, ref });
      });
  }

  /** value in the same unit as the refs; level 0..1 */
  set(value: number, level: number, tc = 0.05) {
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(level, t, tc);
    const v = this.voices;
    if (!v.length) return;
    const x = Math.max(value, 1e-3);
    // find neighbours and equal-power weights
    let i = v.findIndex((s) => s.ref >= x);
    if (i === -1) i = v.length - 1;
    const hi = v[i];
    const lo = v[Math.max(0, i - 1)];
    const f = hi === lo ? 1 : Math.min(1, Math.max(0, (x - lo.ref) / (hi.ref - lo.ref)));
    v.forEach((s) => {
      const w = s === hi ? Math.sin((f * Math.PI) / 2) : s === lo ? Math.cos((f * Math.PI) / 2) : 0;
      s.gain.gain.setTargetAtTime(w, t, tc);
      s.src.playbackRate.setTargetAtTime(Math.min(4, Math.max(0.25, x / s.ref)), t, tc);
    });
  }

  stop() {
    this.voices.forEach((s) => {
      try {
        s.src.stop();
      } catch {
        /* stopped */
      }
      s.src.disconnect();
      s.gain.disconnect();
    });
    this.out.disconnect();
  }
}

/** Synthetic stereo impulse response: early reflections + exponential tail (indoor arena). */
function arenaImpulse(ctx: AudioContext, seconds = 1.6) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let seed = 777 + ch * 31;
    for (let i = 0; i < len; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const n = seed / 2 ** 31 - 1;
      const t = i / ctx.sampleRate;
      const early = [0.011, 0.019, 0.027, 0.041].some((e) => Math.abs(t - e - ch * 0.003) < 0.0006) ? 0.6 : 0;
      d[i] = (n * Math.exp(-t * 3.2) + early) * 0.5;
    }
  }
  return ir;
}

export interface Spatial {
  /** machine and camera positions in three.js world space, camera forward/up */
  machine: [number, number, number];
  camera: [number, number, number];
  forward: [number, number, number];
  up: [number, number, number];
}

export class SampleMachineAudio {
  private ctx: AudioContext;
  private bus: GainNode;
  private panner: PannerNode;
  private dry: GainNode;
  private wet: GainNode;
  private convolver: ConvolverNode;
  private layers: Partial<Record<"motor" | "gear" | "tire" | "roller" | "wash" | "brake", LoopLayer>> = {};
  private motorEq: BiquadFilterNode;
  private motorDrive: WaveShaperNode;
  private tireLow: BiquadFilterNode;
  private ambience: AudioBufferSourceNode | null = null;
  private profile: SoundProfile;
  private geo: MachineGeometry;
  private m: SampleManifest;
  private disposed = false;
  private wasAir = false;
  private last = { lap: -1, mode: "" as SimState["mode"] | "", hump: -1, sectionStart: -1, landed: true, beepAt: 0, motorRps: 0, dHits: 0, clankAt: 0 };
  private corner: CornerVoice;
  /** generated damper clacks (one hit each); the synthesised clack is used until they are loaded */
  private clacks: AudioBuffer[] = [];
  readonly ready: Promise<void>;

  constructor(ctx: AudioContext, out: AudioNode, manifest: SampleManifest, profile: SoundProfile, geo: MachineGeometry) {
    this.ctx = ctx;
    this.m = manifest;
    this.profile = profile;
    this.geo = geo;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0;
    this.bus.gain.setTargetAtTime(1.8, ctx.currentTime, 0.3);
    this.panner = new PannerNode(ctx, { panningModel: "HRTF", distanceModel: "inverse", refDistance: 0.5, maxDistance: 30, rolloffFactor: 0.7 });
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.22;
    this.convolver = ctx.createConvolver();
    this.convolver.buffer = arenaImpulse(ctx);
    this.bus.connect(this.panner);
    this.panner.connect(this.dry).connect(out);
    this.panner.connect(this.convolver).connect(this.wet).connect(out);
    this.motorEq = new BiquadFilterNode(ctx, { type: "peaking", frequency: 2000, Q: 1.2, gain: 4 });
    this.motorDrive = ctx.createWaveShaper();
    this.tireLow = new BiquadFilterNode(ctx, { type: "lowpass", frequency: 4000, Q: 0.7 });
    this.corner = new CornerVoice(ctx, this.bus);
    this.ready = this.build();
  }

  private async layer(set: LoopSet | undefined): Promise<LoopLayer | undefined> {
    if (!set?.files.length) return undefined;
    const bufs = await Promise.all(set.files.map(async (f) => ({ buffer: await load(this.ctx, f.file), ref: f.ref })));
    if (this.disposed) return undefined;
    return new LoopLayer(this.ctx, bufs);
  }

  private motorKey(id: string) {
    const fam = id.replace(/^motor-/, "").replace(/-pro$/, "");
    return this.m.motor[fam] ? fam : "standard";
  }

  private async build() {
    await this.rebuildPartLayers();
    const [gear, wash, brake] = await Promise.all([this.layer(this.m.gear), this.layer(this.m.washboard), this.layer(this.m.brake)]);
    if (this.disposed) return;
    if (gear) gear.out.connect(this.bus);
    if (wash) wash.out.connect(this.bus);
    if (brake) brake.out.connect(this.bus);
    Object.assign(this.layers, { gear, wash, brake });
    if (this.m.wallScrape) {
      const b = await load(this.ctx, this.m.wallScrape).catch(() => null);
      if (this.disposed) return;
      if (b) this.corner.setScrape(b);
    }
    const clacks = this.m.oneShots.damperClack;
    if (clacks?.length) {
      const list = await Promise.all(clacks.map((f) => load(this.ctx, f).catch(() => null)));
      if (this.disposed) return;
      this.clacks = list.filter((b): b is AudioBuffer => !!b);
    }
    if (this.m.ambience) {
      const b = await load(this.ctx, this.m.ambience);
      if (this.disposed) return;
      const src = this.ctx.createBufferSource();
      src.buffer = b;
      src.loop = true;
      const g = this.ctx.createGain();
      g.gain.value = 0.12;
      src.connect(g).connect(this.dry);
      src.start();
      this.ambience = src;
    }
  }

  /** motor / tyre / roller layers depend on the equipped parts */
  private async rebuildPartLayers() {
    const ids = this.partIds;
    const [motor, tire, roller] = await Promise.all([this.layer(this.m.motor[this.motorKey(ids.motor)]), this.layer(this.m.tire[ids.tire] ?? this.m.tire.standard), this.layer(this.m.roller[ids.roller] ?? this.m.roller.plastic)]);
    if (this.disposed) return;
    for (const k of ["motor", "tire", "roller"] as const) this.layers[k]?.stop();
    if (motor) motor.out.connect(this.motorDrive).connect(this.motorEq).connect(this.bus);
    if (tire) tire.out.connect(this.tireLow).connect(this.bus);
    if (roller) roller.out.connect(this.bus);
    Object.assign(this.layers, { motor, tire, roller });
    const mv = this.profile.motor;
    this.motorEq.frequency.value = mv.canResonance;
    const n = 1024;
    const curve = new Float32Array(new ArrayBuffer(n * 4));
    const k = mv.drive * 6;
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = k > 0 ? ((1 + k) * x) / (1 + k * Math.abs(x)) : x;
    }
    this.motorDrive.curve = curve;
  }

  private partIds = { motor: "motor-standard", tire: "standard", roller: "plastic" };

  setMachine(profile: SoundProfile, geo: MachineGeometry, equipped: { motor?: string; tire?: string; roller?: string }) {
    this.profile = profile;
    this.geo = geo;
    const next = {
      motor: equipped.motor ?? "motor-standard",
      tire: (equipped.tire ?? "tire-standard").replace(/^tire-/, ""),
      roller: (equipped.roller ?? "roller-plastic").replace(/^roller-/, ""),
    };
    const changed = JSON.stringify(next) !== JSON.stringify(this.partIds);
    this.partIds = next;
    this.corner.setRollerSoft(/rubber|ゴム/.test(next.roller) ? 1 : /ring/.test(next.roller) ? 0.4 : 0);
    this.tireLow.frequency.value = 1500 + profile.tire.brightness * 2.5;
    if (changed) void this.rebuildPartLayers();
  }

  private oneShot(kind: keyof SampleManifest["oneShots"], level: number, rate = 1) {
    const list = this.m.oneShots[kind];
    if (!list?.length) return;
    const file = list[Math.floor(Math.random() * list.length)];
    void load(this.ctx, file).then((b) => {
      if (this.disposed) return;
      const s = this.ctx.createBufferSource();
      s.buffer = b;
      s.playbackRate.value = rate * (0.95 + Math.random() * 0.1);
      const g = this.ctx.createGain();
      g.gain.value = level;
      s.connect(g).connect(kind === "lap" || kind === "pitBeep" || kind === "buzzer" ? this.dry : this.bus);
      s.start();
    });
  }

  update(state: SimState, section: Section | undefined, spatial: Spatial | null) {
    if (this.disposed) return;
    const t = this.ctx.currentTime;
    if (spatial) {
      const L = this.ctx.listener;
      const [cx, cy, cz] = spatial.camera;
      const [fx, fy, fz] = spatial.forward;
      const [ux, uy, uz] = spatial.up;
      if (L.positionX) {
        L.positionX.setTargetAtTime(cx, t, 0.03);
        L.positionY.setTargetAtTime(cy, t, 0.03);
        L.positionZ.setTargetAtTime(cz, t, 0.03);
        L.forwardX.setTargetAtTime(fx, t, 0.03);
        L.forwardY.setTargetAtTime(fy, t, 0.03);
        L.forwardZ.setTargetAtTime(fz, t, 0.03);
        L.upX.setTargetAtTime(ux, t, 0.03);
        L.upY.setTargetAtTime(uy, t, 0.03);
        L.upZ.setTargetAtTime(uz, t, 0.03);
      }
      this.panner.positionX.setTargetAtTime(spatial.machine[0], t, 0.03);
      this.panner.positionY.setTargetAtTime(spatial.machine[1], t, 0.03);
      this.panner.positionZ.setTargetAtTime(spatial.machine[2], t, 0.03);
    }
    const running = state.mode === "run";
    const v = state.v;
    const f = voiceFrequencies(this.profile, v, this.geo.gearRatio, this.geo.tireRadius);
    const L2 = this.last;

    let unload = 1;
    const airborne = running && state.airborne;
    if (airborne) unload = 1.15;
    // landing: the body physics says the tyres touched down again
    if (running && this.wasAir && !state.airborne) this.oneShot("land", Math.min(1, v / 4.5));
    this.wasAir = running && state.airborne;
    // take-off whoosh when it leaves the ground fast
    if (airborne && !L2.landed) {
      L2.landed = true;
      this.oneShot("whoosh", Math.min(1, v / 5) * 0.6);
    }
    if (!airborne) L2.landed = false;
    // mass dampers: each new hit of a weight on its stop (from the physics) is a metallic clack
    const hits = state.damperHits ?? 0;
    if (running && this.profile.damper && hits > L2.dHits && t >= L2.clankAt) {
      playClank(this.ctx, this.bus, this.profile.damper, state.damperHitV ?? 0.1, 1.3, this.clacks);
      L2.clankAt = t + 0.035;
    }
    L2.dHits = hits;

    const load = Math.min(1, Math.abs(state.current) / 1.6);
    if (running) L2.motorRps = f.motorRps * unload;
    // motor/gear loops are referenced to the fraction of the motor's no-load speed
    const noLoadRps = (this.geo.motor?.noLoadRpm ?? 15000) / 60;
    const frac = (rps: number) => rps / noLoadRps;
    const motorTc = running ? 0.05 : state.mode === "course-out" ? 0.15 : 0.35;
    const motorTarget = running ? L2.motorRps : state.mode === "course-out" ? L2.motorRps * 1.25 : 0.3 * L2.motorRps;
    this.layers.motor?.set(frac(motorTarget), running ? this.profile.motor.gain * 1.4 * (0.45 + 0.55 * load) : 0, motorTc);
    this.layers.gear?.set(running ? frac(L2.motorRps) : 0.05, running ? this.profile.gear.gain * 2.2 * Math.min(1, v / 4) : 0, motorTc);
    const ground = running && !airborne;
    this.layers.tire?.set(Math.max(0.2, v), ground ? this.profile.tire.gain * 1.6 * Math.min(1, v / 4) : 0);
    const corner = ground && section?.kind === "corner" ? Math.min(1.2, (v * v) / 9) : 0;
    this.layers.roller?.set(Math.max(0.2, v), this.profile.roller.gain * 1.2 * corner, 0.06);
    // the wall: rollers hitting it on entry, scraping along it, clicking over the piece joints
    this.corner.update(ground && section?.kind === "corner", v, section?.radius ?? 0.5, state.s, 1.3);
    const wash = ground && section?.kind === "wave" && section.style === "washboard";
    this.layers.wash?.set(Math.max(0.2, v), wash ? 0.9 * Math.min(1, v / 3.5) : 0, 0.03);
    const braking = running && state.brakeOn && !!this.profile.brake;
    this.layers.brake?.set(Math.max(0.2, v), braking && this.profile.brake ? this.profile.brake.gain * 3 * Math.min(1, v / 3) : 0, 0.05);

    if (ground && section?.kind === "wave" && section.style !== "washboard" && section.wavelength) {
      const hump = Math.floor((state.s - section.start) / section.wavelength + 0.5);
      if (hump !== L2.hump) {
        L2.hump = hump;
        this.oneShot("bump", Math.min(0.7, v / 6));
      }
    } else L2.hump = -1;

    if (L2.lap >= 0 && state.lap > L2.lap && running) this.oneShot("lap", 0.5);
    L2.lap = state.lap;
    if (state.mode !== L2.mode) {
      if (state.mode === "course-out") this.oneShot("crash", Math.min(1, v / 4 + 0.4));
      if (state.mode === "stopped-empty") this.oneShot("buzzer", 0.5);
      if ((state.mode === "pit-charge" || state.mode === "break-charge") && L2.mode === "run") this.oneShot("pitBeep", 0.5);
      L2.mode = state.mode;
    }
    if ((state.mode === "pit-charge" || state.mode === "break-charge") && t >= L2.beepAt) {
      L2.beepAt = t + 2.5;
      this.oneShot("pitBeep", 0.25);
    }
  }

  dispose() {
    this.disposed = true;
    const t = this.ctx.currentTime;
    this.bus.gain.setTargetAtTime(0, t, 0.1);
    setTimeout(() => {
      Object.values(this.layers).forEach((l) => l?.stop());
      this.corner.dispose();
      try {
        this.ambience?.stop();
      } catch {
        /* stopped */
      }
      [this.bus, this.panner, this.dry, this.wet, this.convolver, this.motorEq, this.motorDrive, this.tireLow].forEach((n) => n.disconnect());
    }, 500);
  }
}
