/**
 * Study-linked deterministic race simulation.
 *
 * The machine only drives during "study" intervals. During "break" intervals it sits in
 * the pit and the basic charger charges the battery. If the battery runs flat while
 * studying, an automatic pit charger (purchasable facility) charges it during study time;
 * without one the machine waits for the next break.
 *
 * Fixed time step (SIM_DT) → the same input always yields the same result, so the server
 * can recompute and verify a client's race instead of trusting it.
 *
 * `createSimulator` can be advanced incrementally (live view, frame by frame); the batch
 * `simulate()` feeds whole intervals and is the authoritative result. Feeding the same
 * intervals in different chunk sizes gives nearly (not bit-exactly) the same state.
 */
import type { Interval } from "../study/timer";
import { compileCourse, segmentAt, type CompiledSegment, type Course } from "../circuits/course";
import { totalMass, type BatteryState, type MachineSpec } from "../machines/types";
import { AMBIENT_C, motorOutput, packOcv, stepBattery, stepMotorTemp } from "../physics/powertrain";
import {
  AIR_DENSITY,
  AIR_TOLERANCE,
  AUTO_PIT_CHARGER_AMPS,
  BANK_GAIN,
  BANK_SCRAPE_MIN,
  BRAKE_DECEL,
  BRAKE_JUMP_GAIN,
  DAMPER_GAIN,
  SCRAPE_KINK,
  SCRAPE_STUCK,
  BASIC_CHARGER_AMPS,
  CORNER_GRIP_FACTOR,
  COURSE_OUT_PENALTY_S,
  GRAVITY,
  PIT_EXIT_SOC,
  SAMPLE_INTERVAL_S,
  SIM_DT,
  SIM_VERSION,
  STABILITY_REF_MASS_KG,
  WASHBOARD_DRAG,
  WAVE_DAMPING,
} from "../config/sim";

export type SimMode = "run" | "course-out" | "pit-charge" | "stopped-empty" | "break-charge";

export interface Facilities {
  autoPitCharger: boolean;
}

export interface SimSetup {
  machine: MachineSpec;
  course: Course;
  battery: BatteryState;
  facilities: Facilities;
  /** Motor temperature at the start [°C] */
  motorTempC?: number;
  /** Record 1 Hz telemetry samples (batch results); live views can turn this off */
  recordSamples?: boolean;
}

export interface SimInput extends SimSetup {
  intervals: Interval[];
}

export interface SimSample {
  /** Seconds since the first interval started */
  t: number;
  mode: SimMode;
  lap: number;
  /** Distance along the current lap [m] */
  s: number;
  v: number;
  soc: number;
  tempC: number;
  current: number;
}

export interface SimResult {
  simVersion: number;
  courseId: string;
  lapLength: number;
  distanceM: number;
  laps: number;
  bestLapS: number | null;
  lastLapS: number | null;
  maxSpeed: number;
  avgRunSpeed: number;
  runTimeS: number;
  courseOuts: number;
  pitStops: number;
  /** Highest speed / section-limit ratio reached while running (> 1 = flew off) */
  peakRisk: number;
  motorTempMaxC: number;
  battery: BatteryState;
  samples: SimSample[];
}

/** Live state for rendering. */
export interface SimState {
  clock: number;
  mode: SimMode;
  lap: number;
  s: number;
  v: number;
  soc: number;
  tempC: number;
  current: number;
  distanceM: number;
  bestLapS: number | null;
  lastLapS: number | null;
  courseOuts: number;
  pitStops: number;
}

/** Maximum corner speed before the machine flies off the wall-guided course. A banked corner raises it. */
export function cornerSpeedLimit(m: MachineSpec, radius: number, bank = 0, factor = 1): number {
  if (!isFinite(radius)) return Infinity;
  // a reverse bank (negative) tips the machine outward: the limit drops, down to 15 % of a flat corner
  const aLim = ((GRAVITY * CORNER_GRIP_FACTOR * (m.rollerSpan / 2)) / m.cgHeight) * Math.max(0.15, 1 + BANK_GAIN * Math.sin(bank)) * factor;
  return Math.sqrt(aLim * radius);
}

/** Heavier machines are harder to throw off the track on waves and jumps. */
function stability(m: MachineSpec): number {
  return Math.sqrt(totalMass(m) / STABILITY_REF_MASS_KG) * (1 + DAMPER_GAIN * (m.damper ?? 0));
}

/** Over a hump the wheels leave the track when v²·κ > g; slightly airborne is fine, too much flies off. */
export function waveSpeedLimit(m: MachineSpec, kappa: number): number {
  if (kappa <= 0) return Infinity;
  return Math.sqrt((GRAVITY * AIR_TOLERANCE * stability(m)) / kappa);
}

/** Jump: the flight distance v²·sin2θ/g must stay within the landing zone. */
export function jumpSpeedLimit(m: MachineSpec, launch: number, landZone: number): number {
  const s2 = Math.sin(2 * Math.abs(launch));
  if (s2 <= 0) return Infinity;
  // a brake touching the ramp crest shortens and flattens the flight
  return Math.sqrt((GRAVITY * landZone * stability(m)) / s2) * (1 + BRAKE_JUMP_GAIN * (m.brake ?? 0));
}

/**
 * Steep drop off a flat crest: the machine leaves the edge horizontally; on a straight slope of angle α
 * the flight along the slope is 2v²·tanα / (g·cosα). It must land on the slope, not past it (a corner
 * usually follows). Brakes and dampers help as for jumps.
 */
export function dropSpeedLimit(m: MachineSpec, slopeAngle: number, run: number): number {
  const a = Math.abs(slopeAngle);
  if (run <= 0 || a <= 0) return Infinity;
  // horizontal flight distance off the edge = run available → v² = g·run / (2·tanα)  (lands on the slope line)
  return Math.sqrt((GRAVITY * run) / (2 * Math.tan(a))) * Math.sqrt(stability(m)) * (1 + BRAKE_JUMP_GAIN * (m.brake ?? 0));
}

/**
 * Where the track bends sharply upward (foot of a steep climb), low parts touch it: brake sponges and
 * small tyres scrape. Returns 0..1+ (≥ SCRAPE_STUCK = stuck).
 */
export function scrapeAt(m: MachineSpec, kink: number): number {
  if (kink < SCRAPE_KINK) return 0;
  const steep = Math.min(1, (kink - SCRAPE_KINK) / (25 * (Math.PI / 180)) + 0.4);
  return (m.brake ?? 0) * (0.013 / m.tireRadius) ** 2 * steep * (m.rideLow ?? 1);
}

/** Speed fraction lost when a banked corner's approach rubs the brake / low tyres (0 = clean bank-through). */
export function bankScrape(m: MachineSpec, bank: number): number {
  if (bank < BANK_SCRAPE_MIN) return 0;
  return 0.45 * (m.brake ?? 0) * (0.013 / m.tireRadius) ** 2 * (bank / ((30 * Math.PI) / 180)) * (m.rideLow ?? 1);
}

/** Gap jump: below this take-off speed the machine falls into the gap. */
export function gapMinSpeed(launch: number, minFlight: number): number {
  const s2 = Math.sin(2 * Math.abs(launch));
  if (minFlight <= 0) return 0;
  if (s2 <= 0) return Infinity;
  return Math.sqrt((GRAVITY * minFlight) / s2);
}

/** Speed limit of a section (corner, wave or jump landing). */
export function sectionLimit(m: MachineSpec, seg: CompiledSegment): number {
  let lim = cornerSpeedLimit(m, seg.radius, seg.bank, seg.cornerFactor);
  if (seg.waveKappa > 0) lim = Math.min(lim, waveSpeedLimit(m, seg.waveKappa));
  if (seg.launch !== null) lim = Math.min(lim, jumpSpeedLimit(m, seg.launch, seg.landZone));
  return lim;
}

export interface Simulator {
  /** Feed time of one kind [startMs, endMs). The first call fixes t0. */
  advance(kind: Interval["kind"], startMs: number, endMs: number): void;
  state(): SimState;
  result(): SimResult;
  /** End of the last fed time [ms] (null before the first call) */
  fedUntil(): number | null;
}

export function createSimulator(setup: SimSetup): Simulator {
  const m = setup.machine;
  const cc = compileCourse(setup.course);
  const mass = totalMass(m);
  const G = m.gearRatio;
  const r = m.tireRadius;
  const record = setup.recordSamples ?? true;

  let battery: BatteryState = { ...setup.battery };
  let temp = setup.motorTempC ?? AMBIENT_C;
  let v = 0;
  let s = 0;
  let lap = 0;
  let segHint = 0;
  let prevSeg = -1;
  let peakRisk = 0;
  const limits = cc.segments.map((sg) => sectionLimit(m, sg));
  let distance = 0;
  let runTime = 0;
  let maxSpeed = 0;
  let courseOuts = 0;
  let pitStops = 0;
  let tempMax = temp;
  let penalty = 0;
  let stallT = 0;
  let inPit = false;
  let lapStartT: number | null = null;
  let bestLap: number | null = null;
  let lastLap: number | null = null;
  let current = 0;
  let mode: SimMode = "run";

  const samples: SimSample[] = [];
  let t0: number | null = null;
  let fed: number | null = null;
  let nextSample = 0;
  let clock = 0; // seconds since t0 (advances through gaps too)

  const sample = () => {
    if (!record) return;
    while (clock + 1e-9 >= nextSample) {
      samples.push({ t: nextSample, mode, lap, s, v, soc: battery.soc, tempC: temp, current });
      nextSample += SAMPLE_INTERVAL_S;
    }
  };

  const flat = () => {
    const out = motorOutput(m.motor, m.battery, battery, (v * G) / r, temp);
    return battery.soc <= 0 || out.terminalVoltage < m.battery.cutoffVoltage || packOcv(m.battery, battery) < m.battery.cutoffVoltage;
  };

  const step = (kind: Interval["kind"], dt: number) => {
    if (kind === "break") {
      mode = "break-charge";
      v = 0;
      current = battery.soc < 1 ? -BASIC_CHARGER_AMPS : 0;
      battery = stepBattery(m.battery, battery, current, dt);
      temp = stepMotorTemp(m.motor, temp, 0, dt);
      inPit = false;
      lapStartT = null; // a lap interrupted by a break is not timed
    } else if (penalty > 0) {
      mode = "course-out";
      penalty -= dt;
      v = 0;
      current = 0;
      temp = stepMotorTemp(m.motor, temp, 0, dt);
    } else if (inPit || flat()) {
      v = 0;
      if (setup.facilities.autoPitCharger) {
        if (!inPit) pitStops++;
        inPit = true;
        mode = "pit-charge";
        current = -AUTO_PIT_CHARGER_AMPS;
        battery = stepBattery(m.battery, battery, current, dt);
        if (battery.soc >= PIT_EXIT_SOC) inPit = false;
      } else {
        mode = "stopped-empty";
        current = 0;
      }
      temp = stepMotorTemp(m.motor, temp, 0, dt);
      lapStartT = null;
    } else {
      mode = "run";
      const omega = (v * G) / r;
      const out = motorOutput(m.motor, m.battery, battery, omega, temp);
      current = out.current;
      const seg = cc.segments[(segHint = segmentAt(cc, s, segHint))];
      const drive = (out.torque * G * m.drivetrainEfficiency) / r;
      const normal = mass * GRAVITY * Math.cos(seg.grade);
      let resist =
        m.rollingResistance * normal + mass * GRAVITY * Math.sin(seg.grade) + 0.5 * AIR_DENSITY * m.dragArea * v * v + m.bearingLoss * v;
      if (isFinite(seg.radius)) resist += m.rollerFriction * ((mass * v * v) / seg.radius);
      if (seg.waveKappa > 0) resist += WAVE_DAMPING * mass * v * v * seg.waveKappa;
      // brake sponges rub on slopes, humps and jump ramps
      if ((m.brake ?? 0) > 0 && (Math.abs(seg.grade) > 0.07 || seg.waveKappa > 0 || seg.launch !== null)) resist += (m.brake ?? 0) * BRAKE_DECEL * mass;
      if (seg.scrub > 0) resist += WASHBOARD_DRAG * mass * v * v * seg.scrub;
      v = Math.max(0, v + ((drive - resist) / mass) * dt);
      maxSpeed = Math.max(maxSpeed, v);
      const ds = v * dt;
      s += ds;
      distance += ds;
      runTime += dt;
      // lap timing starts only at the start line (initial start) or a line crossing; laps interrupted by
      // a course-out, pit stop or break stay untimed until the next crossing
      if (lapStartT === null && s === 0 && lap === 0 && distance === 0) lapStartT = clock;
      if (s >= cc.lapLength) {
        s -= cc.lapLength;
        lap++;
        segHint = 0;
        if (lapStartT !== null) {
          const lapT = clock + dt - lapStartT;
          lastLap = lapT;
          bestLap = bestLap === null ? lapT : Math.min(bestLap, lapT);
        }
        lapStartT = clock + dt;
      }
      // corners and waves are checked all the way through; a jump only at take-off (entering the landing segment)
      const si = segHint;
      const entering = si !== prevSeg;
      prevSeg = si;
      const lim = seg.launch !== null && !entering ? Math.min(cornerSpeedLimit(m, seg.radius, seg.bank, seg.cornerFactor), waveSpeedLimit(m, seg.waveKappa)) : limits[si];
      if (isFinite(lim)) peakRisk = Math.max(peakRisk, v / lim);
      // too slow over a gap → falls in; stuck on a climb (cannot get up) → the marshal lifts it over
      const fell = entering && seg.minFlight > 0 && v < gapMinSpeed(seg.launch ?? 0, seg.minFlight);
      // flying off a crest into a steep drop
      const overDrop = entering && seg.dropRun > 0 && v > dropSpeedLimit(m, seg.grade, seg.dropRun);
      // bank entry: the twisted approach touches low brakes / small tyres ("bank-through" fails → speed loss)
      if (entering && seg.bank >= BANK_SCRAPE_MIN) v *= 1 - Math.min(0.35, bankScrape(m, seg.bank));
      // brake / low tyres scraping at the foot of a steep climb: lose speed, or get stuck
      let stuck = false;
      if (entering && seg.kink >= SCRAPE_KINK) {
        const sc = scrapeAt(m, seg.kink);
        if (sc >= SCRAPE_STUCK) stuck = true;
        else v *= 1 - Math.min(0.8, sc * 0.9);
      }
      stallT = seg.grade > 0.03 && v < 0.02 && drive <= resist ? stallT + dt : 0;
      if (v > lim || fell || overDrop || stuck || stallT > 1) {
        courseOuts++;
        penalty = COURSE_OUT_PENALTY_S;
        v = 0;
        stallT = 0;
        lapStartT = null;
        // restart past a climb or a gap (a machine cannot restart from standstill there)
        if (seg.grade > 0.03 || seg.minFlight > 0) {
          const next = cc.segments[(si + 1) % cc.segments.length];
          let to = seg.minFlight > 0 ? next.end : seg.end;
          if (to >= cc.lapLength) {
            to -= cc.lapLength;
            lap++;
          }
          s = to;
          segHint = segmentAt(cc, s, si);
          prevSeg = segHint;
        }
      }
      battery = stepBattery(m.battery, battery, current, dt);
      temp = stepMotorTemp(m.motor, temp, out.copperLossW, dt);
      tempMax = Math.max(tempMax, temp);
    }
    clock += dt;
    sample();
  };

  return {
    advance(kind, startMs, endMs) {
      if (endMs <= startMs) return;
      if (t0 === null) t0 = startMs;
      const ivStart = (startMs - t0) / 1000;
      if (ivStart > clock + 1e-9) {
        // gap (session paused across sessions): parked, motor cools
        temp = stepMotorTemp(m.motor, temp, 0, ivStart - clock);
        clock = ivStart;
        v = 0;
      }
      const duration = (endMs - startMs) / 1000;
      const steps = Math.floor(duration / SIM_DT);
      for (let k = 0; k < steps; k++) step(kind, SIM_DT);
      const rem = duration - steps * SIM_DT;
      if (rem > 1e-9) step(kind, rem);
      // snap accumulated float error to the exact interval end so sampling and later gaps stay aligned
      clock = (endMs - t0) / 1000;
      sample();
      fed = endMs;
    },
    state: () => ({
      clock,
      mode,
      lap,
      s,
      v,
      soc: battery.soc,
      tempC: temp,
      current,
      distanceM: distance,
      bestLapS: bestLap,
      lastLapS: lastLap,
      courseOuts,
      pitStops,
    }),
    result: () => ({
      simVersion: SIM_VERSION,
      courseId: cc.id,
      lapLength: cc.lapLength,
      distanceM: distance,
      laps: lap,
      bestLapS: bestLap,
      lastLapS: lastLap,
      maxSpeed,
      avgRunSpeed: runTime > 0 ? distance / runTime : 0,
      runTimeS: runTime,
      courseOuts,
      pitStops,
      peakRisk,
      motorTempMaxC: tempMax,
      battery,
      samples,
    }),
    fedUntil: () => fed,
  };
}

export function simulate(input: SimInput): SimResult {
  const sim = createSimulator(input);
  for (const iv of input.intervals) sim.advance(iv.kind, iv.start, iv.end);
  return sim.result();
}

/**
 * Feed a live simulator with everything new since its last call. `intervals` must be the
 * current full interval list of the session (the last one grows with time).
 */
export function feedLive(sim: Simulator, intervals: Interval[]): void {
  const from = sim.fedUntil();
  for (const iv of intervals) {
    const start = from === null ? iv.start : Math.max(iv.start, from);
    if (iv.end > start) sim.advance(iv.kind, start, iv.end);
  }
}
