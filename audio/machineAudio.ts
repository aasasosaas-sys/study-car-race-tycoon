"use client";

/**
 * Real-time machine sound synthesis (Web Audio). Every voice is driven by the simulated state,
 * so the sound follows the parts: motor whine from the motor's rev/s, gear whine from the two
 * gear meshes, tyre rumble from speed, roller noise only while the rollers ride the wall, and
 * section sounds (washboard rattle, wave bumps, jump landing, course-out crash).
 */
import { playClank } from "./damperClank";
import { CornerVoice } from "./cornerSounds";
import type { SimState } from "../game/simulation/run";
import type { Section } from "../game/circuits/geometry";
import { noiseBuffer } from "./context";
import { voiceFrequencies, type SoundProfile } from "./profiles";

export interface MachineGeometry {
  gearRatio: number;
  tireRadius: number;
  motor?: { noLoadRpm: number };
}

export interface AudioFrame {
  state: SimState;
  section?: Section;
  /** 1 = camera close to the machine, lower = overview */
  near: number;
}

const TC = 0.04; // parameter smoothing [s]

function shaperCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 1024;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = drive * 20;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = k > 0 ? ((1 + k) * x) / (1 + k * Math.abs(x)) : x;
  }
  return curve;
}

export class MachineAudio {
  private ctx: AudioContext;
  private bus: GainNode;
  private nodes: AudioNode[] = [];
  private sources: AudioScheduledSourceNode[] = [];
  private profile!: SoundProfile;
  private geo!: MachineGeometry;

  // motor
  private motorOsc: OscillatorNode;
  private motorOsc2: OscillatorNode;
  private motorH: GainNode;
  private shaper: WaveShaperNode;
  private canPeak: BiquadFilterNode;
  private motorGain: GainNode;
  private brushBand: BiquadFilterNode;
  private brushGain: GainNode;
  // gears
  private pinion: OscillatorNode;
  private spur: OscillatorNode;
  private pinionBand: BiquadFilterNode;
  private spurBand: BiquadFilterNode;
  private gearGain: GainNode;
  // tyres
  private tireLow: BiquadFilterNode;
  private tireGain: GainNode;
  private tread: OscillatorNode;
  private treadGain: GainNode;
  // rollers
  private rollerBand: BiquadFilterNode;
  private rollerLfo: OscillatorNode;
  private rollerLfoDepth: GainNode;
  private rollerAm: GainNode;
  private rollerGain: GainNode;
  private balls: OscillatorNode;
  private ballsGain: GainNode;
  // brake sponge rub
  private brakeBand: BiquadFilterNode;
  private brakeGain: GainNode;
  // washboard
  private washLfo: OscillatorNode;
  private washAm: GainNode;
  private washGain: GainNode;

  private corner: CornerVoice;
  private last: { mode?: SimState["mode"]; lap: number; hump: number; flying: boolean; landed: boolean; sectionStart: number; motorF: number; beepAt: number; dHits: number; clankAt: number } = {
    lap: -1,
    hump: -1,
    flying: false,
    landed: false,
    sectionStart: -1,
    motorF: 0,
    beepAt: 0,
    dHits: 0,
    clankAt: 0,
  };

  constructor(ctx: AudioContext, out: AudioNode, profile: SoundProfile, geo: MachineGeometry) {
    this.ctx = ctx;
    this.bus = this.gain(0);
    this.bus.connect(out);
    this.corner = new CornerVoice(ctx, this.bus);
    this.bus.gain.setTargetAtTime(1, ctx.currentTime, 0.2);
    const noise = () => {
      const s = ctx.createBufferSource();
      s.buffer = noiseBuffer(ctx);
      s.loop = true;
      // decorrelate the noise voices
      s.start(0, Math.random() * 1.9);
      this.sources.push(s);
      return s;
    };
    const osc = (type: OscillatorType, f = 100) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = f;
      o.start();
      this.sources.push(o);
      return o;
    };

    // motor: whine (+ octave partial) → drive → can resonance
    this.motorOsc = osc("triangle");
    this.motorOsc2 = osc("square");
    this.motorH = this.gain(0);
    this.shaper = ctx.createWaveShaper();
    this.canPeak = this.filter("peaking", 1800, 2, 8);
    const motorLow = this.filter("lowpass", 7000, 0.7);
    this.motorGain = this.gain(0);
    this.motorOsc.connect(this.shaper);
    this.motorOsc2.connect(this.motorH).connect(this.shaper);
    this.shaper.connect(this.canPeak).connect(motorLow).connect(this.motorGain).connect(this.bus);
    // brushes: band-limited hiss that grows with current
    this.brushBand = this.filter("bandpass", 5200, 0.9);
    this.brushGain = this.gain(0);
    noise().connect(this.brushBand).connect(this.brushGain).connect(this.bus);

    // gears: pinion mesh + second-stage spur mesh, each through a resonant band
    this.pinion = osc("triangle");
    this.spur = osc("triangle");
    this.pinionBand = this.filter("bandpass", 1000, 6);
    this.spurBand = this.filter("bandpass", 600, 6);
    this.gearGain = this.gain(0);
    this.pinion.connect(this.pinionBand).connect(this.gearGain);
    this.spur.connect(this.spurBand).connect(this.gearGain);
    this.gearGain.connect(this.bus);

    // tyres: rolling roar + tread hum
    this.tireLow = this.filter("lowpass", 300, 0.8);
    this.tireGain = this.gain(0);
    noise().connect(this.tireLow).connect(this.tireGain).connect(this.bus);
    this.tread = osc("sine");
    this.treadGain = this.gain(0);
    this.tread.connect(this.treadGain).connect(this.bus);

    // rollers: wall-contact noise, amplitude-modulated at the roller's rotation
    this.rollerBand = this.filter("bandpass", 2000, 4);
    this.rollerAm = this.gain(0.5);
    this.rollerLfo = osc("square");
    this.rollerLfoDepth = this.gain(0.5);
    this.rollerLfo.connect(this.rollerLfoDepth).connect(this.rollerAm.gain);
    this.rollerGain = this.gain(0);
    noise().connect(this.rollerBand).connect(this.rollerAm).connect(this.rollerGain).connect(this.bus);
    this.balls = osc("sine");
    this.ballsGain = this.gain(0);
    this.balls.connect(this.ballsGain).connect(this.bus);

    // washboard rattle: noise gated at the bump rate
    const washBand = this.filter("bandpass", 900, 1.5);
    this.washAm = this.gain(0.5);
    this.washLfo = osc("square", 30);
    const washDepth = this.gain(0.5);
    this.washLfo.connect(washDepth).connect(this.washAm.gain);
    this.washGain = this.gain(0);
    noise().connect(washBand).connect(this.washAm).connect(this.washGain).connect(this.bus);

    // brake: dry scrubbing hiss while the sponge touches a slope / ramp
    this.brakeBand = this.filter("bandpass", 800, 1.2);
    this.brakeGain = this.gain(0);
    noise().connect(this.brakeBand).connect(this.brakeGain).connect(this.bus);

    this.setMachine(profile, geo);
  }

  private gain(v: number) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    this.nodes.push(g);
    return g;
  }

  private filter(type: BiquadFilterType, f: number, q: number, gainDb = 0) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.gain.value = gainDb;
    this.nodes.push(b);
    return b;
  }

  private to(p: AudioParam, v: number, tc = TC) {
    p.setTargetAtTime(Number.isFinite(v) ? v : 0, this.ctx.currentTime, tc);
  }

  setMachine(profile: SoundProfile, geo: MachineGeometry) {
    this.profile = profile;
    this.geo = geo;
    const m = profile.motor;
    this.motorOsc.type = m.wave;
    this.shaper.curve = shaperCurve(m.drive);
    this.canPeak.frequency.value = m.canResonance;
    this.to(this.motorH.gain, m.harmonic * 0.5);
    this.pinion.type = profile.gear.wave;
    this.spur.type = profile.gear.wave;
    this.pinionBand.Q.value = profile.gear.q;
    this.spurBand.Q.value = profile.gear.q;
    if (profile.brake) this.brakeBand.frequency.value = profile.brake.band;
    const r = profile.roller;
    this.rollerBand.frequency.value = r.band;
    this.rollerBand.Q.value = r.kind === "ring" ? 14 : r.kind === "whir" ? 2 : 4;
    this.rollerLfo.type = r.kind === "click" ? "square" : "sine";
    this.rollerLfoDepth.gain.value = r.kind === "click" ? 0.5 : r.kind === "ring" ? 0.25 : 0.1;
  }

  /** Called every animation frame with the current simulated state. */
  update({ state, section, near }: AudioFrame) {
    const p = this.profile;
    const running = state.mode === "run";
    const v = state.v;
    const f = voiceFrequencies(p, v, this.geo.gearRatio, this.geo.tireRadius);
    const now = this.ctx.currentTime;
    const L = this.last;

    // mass dampers: a metallic clack for every hit of a weight on its stop (from the physics)
    const hits = state.damperHits ?? 0;
    if (running && p.damper && hits > L.dHits && now >= L.clankAt) {
      playClank(this.ctx, this.bus, p.damper, state.damperHitV ?? 0.1, near);
      L.clankAt = now + 0.035;
    }
    L.dHits = hits;

    // jump: wheels unload in the air → the motor revs up; thud on landing
    let unload = 1;
    if (running && section?.launch) {
      if (L.sectionStart !== section.start) {
        L.sectionStart = section.start;
        L.flying = true;
        L.landed = false;
        this.whoosh(Math.min(1, v / 5));
      }
      const u = (state.s - section.start) / (section.end - section.start);
      if (u < 0.7) unload = 1.15;
      else if (!L.landed) {
        L.landed = true;
        L.flying = false;
        this.thud(Math.min(1, v / 4.5));
      }
    } else if (section?.start !== L.sectionStart) {
      L.sectionStart = section?.start ?? -1;
      L.flying = false;
    }

    // motor
    if (running) {
      L.motorF = f.commutator * unload;
      this.to(this.motorOsc.frequency, Math.max(40, L.motorF));
      this.to(this.motorOsc2.frequency, Math.max(80, L.motorF * 2));
      const load = Math.min(1, Math.abs(state.current) / 1.6);
      this.to(this.motorGain.gain, p.motor.gain * (0.35 + 0.65 * load) * Math.min(1, v / 0.4 + 0.25) * near);
      this.to(this.brushGain.gain, p.motor.brush * load * 0.25 * near);
    } else if (state.mode === "course-out") {
      // flung off the track: the free wheels scream for a moment, then the motor is switched off
      this.to(this.motorOsc.frequency, L.motorF * 1.3, 0.15);
      this.to(this.motorOsc2.frequency, L.motorF * 2.6, 0.15);
      this.to(this.motorGain.gain, 0, 0.45);
      this.to(this.brushGain.gain, 0, 0.3);
    } else {
      // wind down
      this.to(this.motorOsc.frequency, 30, 0.35);
      this.to(this.motorOsc2.frequency, 60, 0.35);
      this.to(this.motorGain.gain, 0, 0.25);
      this.to(this.brushGain.gain, 0, 0.15);
    }

    // gears
    const gearLevel = running ? p.gear.gain * Math.min(1, v / 4) ** 0.8 * near : 0;
    this.to(this.pinion.frequency, Math.max(30, f.pinionMesh * unload));
    this.to(this.spur.frequency, Math.max(30, f.spurMesh * unload));
    this.to(this.pinionBand.frequency, Math.max(60, f.pinionMesh * unload));
    this.to(this.spurBand.frequency, Math.max(60, f.spurMesh * unload));
    this.to(this.gearGain.gain, gearLevel, running ? TC : 0.25);

    // tyres (silent while airborne)
    const onGround = running && !(L.flying && unload > 1);
    const roll = onGround ? Math.min(1, v / 4.5) : 0;
    this.to(this.tireLow.frequency, 150 + v * p.tire.brightness);
    this.to(this.tireGain.gain, p.tire.gain * roll * near);
    this.to(this.tread.frequency, Math.max(20, f.tread));
    this.to(this.treadGain.gain, 0.08 * roll * near);

    // rollers: only while the machine is guided by the wall in a corner
    const cornering = onGround && section?.kind === "corner";
    const side = cornering ? Math.min(1.2, (v * v) / 9) : 0;
    this.to(this.rollerLfo.frequency, Math.max(4, f.roller));
    this.to(this.rollerGain.gain, p.roller.gain * side * near, 0.06);
    this.to(this.balls.frequency, Math.max(40, f.roller * 7));
    this.to(this.ballsGain.gain, p.roller.kind === "whir" ? 0.05 * side * near : p.roller.kind === "ring" ? 0.025 * side * near : 0, 0.06);
    this.corner.update(cornering, v, section?.radius ?? 0.5, state.s, near);

    // brake sponge on slopes, humps, ramps and climbing corners
    const braking = running && state.brakeOn && !!p.brake;
    this.to(this.brakeGain.gain, braking && p.brake ? p.brake.gain * Math.min(1, v / 3) * near : 0, 0.05);

    // washboard rattle / wave bumps
    const wash = onGround && section?.kind === "wave" && section.style === "washboard";
    if (wash && section?.wavelength) this.to(this.washLfo.frequency, Math.max(5, v / section.wavelength));
    this.to(this.washGain.gain, wash ? 0.5 * Math.min(1, v / 3.5) * near : 0, 0.03);
    if (onGround && section?.kind === "wave" && section.style !== "washboard" && section.wavelength) {
      const hump = Math.floor((state.s - section.start) / section.wavelength + 0.5);
      if (hump !== L.hump) {
        L.hump = hump;
        this.thud(Math.min(0.6, v / 7));
      }
    } else L.hump = -1;

    // events
    if (L.lap >= 0 && state.lap > L.lap && running) this.chime();
    L.lap = state.lap;
    if (state.mode !== L.mode) {
      if (state.mode === "course-out") this.crash(Math.min(1, v / 4 + 0.4));
      if (state.mode === "stopped-empty") this.buzzer();
      if ((state.mode === "pit-charge" || state.mode === "break-charge") && L.mode === "run") this.beep(1320, 0.12, 0.12);
      L.mode = state.mode;
    }
    if ((state.mode === "pit-charge" || state.mode === "break-charge") && now >= L.beepAt) {
      L.beepAt = now + 2.5;
      this.beep(1560, 0.05, 0.05);
    }
  }

  // ---- one-shot sounds -------------------------------------------------------------------

  private burst(dur: number, type: BiquadFilterType, f: number, q: number, level: number, at = this.ctx.currentTime) {
    const s = this.ctx.createBufferSource();
    s.buffer = noiseBuffer(this.ctx);
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    s.connect(b).connect(g).connect(this.bus);
    s.start(at, Math.random() * 1.5);
    s.stop(at + dur + 0.05);
  }

  private tone(type: OscillatorType, f0: number, f1: number, dur: number, level: number, at = this.ctx.currentTime) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, at);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(this.bus);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  /** Chassis hitting the track (landing, humps). */
  thud(strength: number) {
    this.tone("sine", 140, 45, 0.18, 0.5 * strength);
    this.burst(0.08, "lowpass", 900, 0.7, 0.35 * strength);
    // plastic body rattle
    this.burst(0.05, "bandpass", 2600, 3, 0.15 * strength, this.ctx.currentTime + 0.03);
  }

  whoosh(strength: number) {
    this.burst(0.35, "bandpass", 1200, 0.6, 0.18 * strength);
  }

  /** Flying off: wall impact, then the machine tumbling on the floor. */
  crash(strength: number) {
    const t = this.ctx.currentTime;
    this.burst(0.12, "bandpass", 1400, 1.2, 0.6 * strength, t);
    this.tone("triangle", 260, 70, 0.2, 0.35 * strength, t);
    [0.18, 0.31, 0.42, 0.5, 0.57].forEach((d, i) => this.burst(0.04, "bandpass", 2200 + i * 300, 4, 0.3 * strength * (1 - i * 0.15), t + d));
  }

  chime() {
    const t = this.ctx.currentTime;
    this.tone("sine", 1318, 1318, 0.25, 0.12, t);
    this.tone("sine", 1976, 1976, 0.35, 0.1, t + 0.09);
  }

  beep(f: number, dur: number, level: number) {
    this.tone("sine", f, f, dur, level);
  }

  buzzer() {
    const t = this.ctx.currentTime;
    this.tone("square", 330, 300, 0.22, 0.12, t);
    this.tone("square", 262, 240, 0.32, 0.12, t + 0.28);
  }

  /** Fade out and release every node. */
  dispose() {
    const t = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(t);
    this.bus.gain.setTargetAtTime(0, t, 0.08);
    setTimeout(() => {
      this.corner.dispose();
      this.sources.forEach((s) => {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
        s.disconnect();
      });
      this.nodes.forEach((n) => n.disconnect());
      this.bus.disconnect();
    }, 400);
  }
}
