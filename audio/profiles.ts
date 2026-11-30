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
import type { Equipped } from "../game/parts/build";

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

export interface SoundProfile {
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
};

const GEARS: Record<string, GearVoice> = {
  "gear-4.0": { pinionTeeth: 8, spurTeeth: 20, wave: "triangle", gain: 0.18, q: 6 },
  "gear-4.2": { pinionTeeth: 8, spurTeeth: 21, wave: "sawtooth", gain: 0.2, q: 5 },
  // high-speed gear: brighter, singing whine
  "gear-3.5": { pinionTeeth: 8, spurTeeth: 18, wave: "triangle", gain: 0.24, q: 8 },
  // precision-cut: quiet and pure
  "gear-3.7-precision": { pinionTeeth: 8, spurTeeth: 19, wave: "sine", gain: 0.1, q: 18 },
};

const TIRES: Record<string, TireVoice> = {
  "tire-standard": { brightness: 700, treadBlocks: 18, gain: 0.35 },
  "tire-low": { brightness: 900, treadBlocks: 16, gain: 0.32 },
  // hard compound: hissy, brighter
  "tire-hard": { brightness: 1500, treadBlocks: 22, gain: 0.42 },
  "tire-large": { brightness: 560, treadBlocks: 20, gain: 0.38 },
};

const ROLLERS: Record<string, RollerVoice> = {
  "roller-plastic": { radius: 0.0065, kind: "click", band: 1800, gain: 0.5 },
  "roller-bearing": { radius: 0.0065, kind: "whir", band: 4200, gain: 0.35 },
  "roller-wide": { radius: 0.0085, kind: "ring", band: 5600, gain: 0.4 },
};

export function soundProfile(equipped: Partial<Equipped>): SoundProfile {
  return {
    motor: MOTORS[equipped.motor ?? ""] ?? MOTORS["motor-standard"],
    gear: GEARS[equipped.gear ?? ""] ?? GEARS["gear-4.0"],
    tire: TIRES[equipped.tire ?? ""] ?? TIRES["tire-standard"],
    roller: ROLLERS[equipped.roller ?? ""] ?? ROLLERS["roller-plastic"],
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
