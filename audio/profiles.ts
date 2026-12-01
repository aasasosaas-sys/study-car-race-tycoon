/**
 * Sound character of each part (pure data, no Web Audio). The synthesizer in `machineAudio.ts`
 * turns these into sound; the frequencies come from the machine's real state:
 *   motor speed  ω = v · gearRatio / tireRadius
 *   commutator   f = rev/s · poles      (3-pole can motor → buzzing whine)
 *   pinion mesh  f = rev/s · 8 teeth    (gear whine)
 *   spur mesh    f = wheel rev/s · spur teeth   (second stage of the two-stage reduction)
 *   tyre tread   f = wheel rev/s · tread blocks
 *   rollers      f = v / (2π · roller radius)
 */
import { damperVoice, type DamperVoice } from "./damperClank";
import type { Equipped } from "../game/parts/build";
import { getPart } from "../game/parts/catalog";

export interface MotorVoice {
  /** commutator pulses per revolution */
  poles: number;
  /** oscillator waveform of the whine */
  wave: OscillatorType;
  /** extra octave partial (0..1): hotter motors sound harsher */
  harmonic: number;
  /** waveshaper drive (0 = clean) */
  drive: number;
  /** brush noise level per amp */
  brush: number;
  /** resonance of the motor can [Hz] */
  canResonance: number;
  gain: number;
}

export interface GearVoice {
  pinionTeeth: number;
  spurTeeth: number;
  wave: OscillatorType;
  gain: number;
  /** bandpass Q: precision gears ring purer */
  q: number;
}

export interface TireVoice {
  /** noise lowpass cutoff per m/s [Hz] */
  brightness: number;
  treadBlocks: number;
  gain: number;
}

export interface RollerVoice {
  radius: number;
  /** "click" = plastic rattle, "whir" = ball bearing, "ring" = metal */
  kind: "click" | "whir" | "ring";
  /** centre of the contact noise [Hz] */
  band: number;
  gain: number;
}

/** Brake sponge rubbing on slopes and ramps */
export interface BrakeVoice {
  band: number;
  gain: number;
}

const BRAKES: Record<string, BrakeVoice> = {
  "brake-soft": { band: 900, gain: 0.12 },
  "brake-mid": { band: 800, gain: 0.2 },
  "brake-hard": { band: 700, gain: 0.3 },
  // carbon stay: harder, scratchier
  "brake-carbon-stay": { band: 2400, gain: 0.22 },
};

export interface SoundProfile {
  brake: BrakeVoice | null;
  /** mass damper clack (audio/damperClank.ts) */
  damper: DamperVoice | null;
  motor: MotorVoice;
  gear: GearVoice;
  tire: TireVoice;
  roller: RollerVoice;
}

const MOTORS: Record<string, MotorVoice> = {
  // smooth, mid-pitched hum
  "motor-standard": { poles: 3, wave: "triangle", harmonic: 0.15, drive: 0, brush: 0.25, canResonance: 1800, gain: 0.5 },
  // low growl with strong brush noise (torque motor: thick windings, high current)
  "motor-torque": { poles: 3, wave: "sawtooth", harmonic: 0.1, drive: 0.6, brush: 0.45, canResonance: 1200, gain: 0.55 },
  // thin, high whine
  "motor-speed": { poles: 3, wave: "sawtooth", harmonic: 0.35, drive: 0.2, brush: 0.3, canResonance: 2600, gain: 0.5 },
  // screaming, gritty
  "motor-hyper": { poles: 3, wave: "square", harmonic: 0.55, drive: 1.4, brush: 0.55, canResonance: 3400, gain: 0.45 },
  // round, slightly brighter than standard
  "motor-atomic": { poles: 3, wave: "triangle", harmonic: 0.25, drive: 0.15, brush: 0.3, canResonance: 2100, gain: 0.5 },
  // light and airy, little brush noise
  "motor-rev": { poles: 3, wave: "sawtooth", harmonic: 0.2, drive: 0.05, brush: 0.18, canResonance: 2400, gain: 0.45 },
  // clean, efficient whistle
  "motor-light": { poles: 3, wave: "sine", harmonic: 0.3, drive: 0, brush: 0.15, canResonance: 2900, gain: 0.5 },
  // thick and aggressive
  "motor-power": { poles: 3, wave: "sawtooth", harmonic: 0.45, drive: 1.0, brush: 0.5, canResonance: 2200, gain: 0.5 },
  // shrill, hot
  "motor-sprint": { poles: 3, wave: "square", harmonic: 0.7, drive: 1.8, brush: 0.6, canResonance: 4000, gain: 0.42 },
  // double-shaft flagship: dual-ended whine
  "motor-mach-pro": { poles: 3, wave: "square", harmonic: 0.6, drive: 1.2, brush: 0.45, canResonance: 3700, gain: 0.45 },
};

const GEARS: Record<string, GearVoice> = {
  "gear-4.0": { pinionTeeth: 8, spurTeeth: 20, wave: "triangle", gain: 0.18, q: 6 },
  "gear-4.2": { pinionTeeth: 8, spurTeeth: 21, wave: "sawtooth", gain: 0.2, q: 5 },
  // high-speed gear: brighter, singing whine
  "gear-3.5": { pinionTeeth: 8, spurTeeth: 18, wave: "triangle", gain: 0.24, q: 8 },
  // precision-cut: quiet and pure
  "gear-3.7-precision": { pinionTeeth: 8, spurTeeth: 19, wave: "sine", gain: 0.1, q: 18 },
  "gear-3.7": { pinionTeeth: 8, spurTeeth: 19, wave: "triangle", gain: 0.2, q: 7 },
  // low gear: growling, slow beat
  "gear-5.0": { pinionTeeth: 8, spurTeeth: 25, wave: "sawtooth", gain: 0.22, q: 4 },
  // double-shaft sets drive both axles directly: one mesh per side, a little brighter
  "gear-4.0-pro": { pinionTeeth: 9, spurTeeth: 22, wave: "triangle", gain: 0.16, q: 7 },
  "gear-3.7-pro": { pinionTeeth: 9, spurTeeth: 21, wave: "triangle", gain: 0.18, q: 8 },
  "gear-3.5-pro": { pinionTeeth: 9, spurTeeth: 20, wave: "triangle", gain: 0.22, q: 9 },
  "gear-3.5-pro-precision": { pinionTeeth: 9, spurTeeth: 20, wave: "sine", gain: 0.1, q: 20 },
};

const TIRES: Record<string, TireVoice> = {
  "tire-standard": { brightness: 700, treadBlocks: 18, gain: 0.35 },
  "tire-low": { brightness: 900, treadBlocks: 16, gain: 0.32 },
  // hard compound: hissy, brighter
  "tire-hard": { brightness: 1500, treadBlocks: 22, gain: 0.42 },
  "tire-large": { brightness: 560, treadBlocks: 20, gain: 0.38 },
  "tire-low-hard": { brightness: 1400, treadBlocks: 18, gain: 0.38 },
  // sponge: soft, muffled whoosh
  "tire-sponge": { brightness: 380, treadBlocks: 0, gain: 0.26 },
  "tire-large-hard": { brightness: 1250, treadBlocks: 22, gain: 0.44 },
  "tire-xl": { brightness: 500, treadBlocks: 24, gain: 0.42 },
};

const ROLLERS: Record<string, RollerVoice> = {
  "roller-plastic": { radius: 0.0065, kind: "click", band: 1800, gain: 0.5 },
  "roller-bearing": { radius: 0.0065, kind: "whir", band: 4200, gain: 0.35 },
  "roller-wide": { radius: 0.0085, kind: "ring", band: 5600, gain: 0.4 },
  // aluminium with a plastic ring: softer whir
  "roller-alu-ring": { radius: 0.0065, kind: "whir", band: 3000, gain: 0.3 },
  "roller-2stage": { radius: 0.0065, kind: "ring", band: 4800, gain: 0.35 },
  "roller-plastic-19": { radius: 0.0095, kind: "click", band: 1400, gain: 0.45 },
  "roller-low-friction": { radius: 0.0095, kind: "whir", band: 5200, gain: 0.25 },
};

/**
 * A voice for parts without a hand-tuned one, derived from the part's own numbers (deterministic), so every
 * motor / gear / tyre / roller still sounds different.
 */
function derived(id: string): MotorVoice | GearVoice | TireVoice | RollerVoice | null {
  const p = getPart(id);
  if (!p) return null;
  switch (p.category) {
    case "motor": {
      const rpm = p.motor.noLoadRpm;
      const hot = Math.max(0, (rpm - 18000) / 12000);
      return { poles: 3, wave: hot > 0.6 ? "square" : rpm > 18500 ? "sawtooth" : "triangle", harmonic: 0.15 + hot * 0.5, drive: Math.max(0, (1 - p.motor.resistance) * 2.2), brush: 0.2 + p.motor.frictionTorque * 300, canResonance: 1200 + (rpm - 15000) * 0.17, gain: 0.48 } as MotorVoice;
    }
    case "gear": {
      const spur = Math.round(p.gearRatio * (p.shaft === "double" ? 5.5 : 5));
      return { pinionTeeth: p.shaft === "double" ? 9 : 8, spurTeeth: spur, wave: p.efficiency >= 0.74 ? "sine" : "triangle", gain: p.efficiency >= 0.74 ? 0.12 : 0.19, q: p.efficiency >= 0.74 ? 14 : 7 } as GearVoice;
    }
    case "tire":
      return { brightness: Math.round(300 + (0.04 - p.rollingResistance) * 60000 - p.bounce * 400), treadBlocks: p.bounce > 0.2 ? 0 : Math.round(p.diameterMm * 0.75), gain: 0.3 + (0.04 - p.rollingResistance) * 6 } as TireVoice;
    case "roller":
      return { radius: (p.span > 0.103 ? 0.0095 : p.span > 0.1 ? 0.0085 : 0.0065), kind: p.friction >= 0.055 ? "click" : p.friction <= 0.042 ? "ring" : "whir", band: Math.round(1200 + (0.07 - p.friction) * 120000), gain: 0.3 + p.friction * 2 } as RollerVoice;
    default:
      return null;
  }
}

/** Exact voice, else the single-shaft sibling of a PRO part (same motor family), else one derived from the part, else the fallback. */
function voice<T>(table: Record<string, T>, id: string | undefined, fallback: string): T {
  if (id && table[id]) return table[id];
  const family = id?.replace(/-pro$/, "");
  if (family && table[family]) return table[family];
  return ((id && (derived(id) as T | null)) || table[fallback]) as T;
}

export function soundProfile(equipped: Partial<Equipped>): SoundProfile {
  return {
    brake: equipped.brake && equipped.brake !== "brake-none" ? (BRAKES[equipped.brake] ?? BRAKES["brake-mid"]) : null,
    damper: damperVoice(equipped.damper),
    motor: voice(MOTORS, equipped.motor, "motor-standard"),
    gear: voice(GEARS, equipped.gear, "gear-4.0"),
    tire: voice(TIRES, equipped.tire, "tire-standard"),
    roller: voice(ROLLERS, equipped.roller, "roller-plastic"),
  };
}

/** Frequencies for a machine state (pure, testable). */
export function voiceFrequencies(p: SoundProfile, v: number, gearRatio: number, tireRadius: number) {
  const wheelRps = v / (2 * Math.PI * tireRadius);
  const motorRps = wheelRps * gearRatio;
  return {
    motorRps,
    commutator: motorRps * p.motor.poles,
    pinionMesh: motorRps * p.gear.pinionTeeth,
    spurMesh: wheelRps * p.gear.spurTeeth,
    tread: wheelRps * p.tire.treadBlocks,
    roller: v / (2 * Math.PI * p.roller.radius),
  };
}
