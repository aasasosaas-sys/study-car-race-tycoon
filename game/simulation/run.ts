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
import { activeCharger, CAR_SWAP_S, PACK_SWAP_S, sparesFor, type Facilities } from "../pit/chargers";
import { compileCourse, segmentAt, type CompiledSegment, type Course } from "../circuits/course";
import { buildProfile, DS, roadAt, type TrackProfile } from "./profile";
import { BODY, bodyParams, dampersSettled, loadedHalfSpan, restBody, rollerHeightOf, scrubDrag, stepBody, trackSpeed, type BodyState, type OutReason } from "./body";
import { totalMass, type BatteryState, type MachineSpec } from "../machines/types";
import { AMBIENT_C, motorOutput, packOcv, stepBattery, stepMotorTemp } from "../physics/powertrain";
import {
  AIR_DENSITY,
  AIR_TOLERANCE,
  BANK_GAIN,
  BANK_SCRAPE_MIN,
  BRAKE_DECEL,
  BRAKE_JUMP_GAIN,
  DAMPER_GAIN,
  SCRAPE_KINK,
  SCRAPE_STUCK,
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

export type { Facilities } from "../pit/chargers";

export interface SimSetup {
  machine: MachineSpec;
  course: Course;
  battery: BatteryState;
  facilities: Facilities;
  /** charge of the spare packs that come with the charger (2本同時充電器) */
  spares?: BatteryState[];
  /** the second machine of a 2台交代ステーション */
  relay?: { machine: MachineSpec; battery: BatteryState };
  /** Pit charging current multiplier from research (1 = none) */
  chargeBoost?: number;
  /** Motor temperature at the start [°C] */
  motorTempC?: number;
  /** Record 1 Hz telemetry samples (batch results); live views can turn this off */
  recordSamples?: boolean;
  /** parts swapped during the session: from `at` [epoch ms] the main machine is `machine` */
  changes?: { at: number; machine: MachineSpec }[];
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
  /** Highest tipping / lift ratio reached while running (≥ 1 = flew off) */
  peakRisk: number;
  /** course-outs by cause */
  outReasons: Partial<Record<OutReason, number>>;
  motorTempMaxC: number;
  /** final battery of the main machine (the one in the profile) */
  battery: BatteryState;
  /** spare packs and the relay machine's battery after the session */
  spares: BatteryState[];
  relayBattery: BatteryState | null;
  packSwaps: number;
  carSwaps: number;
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
  /** body attitude for rendering: CG height above its resting height [m], pitch relative to the road, roll (outward) */
  lift: number;
  pitchRel: number;
  roll: number;
  airborne: boolean;
  brakeOn: boolean;
  /** mass damper weights (per unit, same order as MachineSpec.massDampers): height above resting on the lower stop [m] */
  damperLift?: number[];
  /** stop hits so far (grows; a change = clack) and the hardest recent hit's speed [m/s] */
  damperHits?: number;
  damperHitV?: number;
  lastOut: OutReason | null;
  /** which machine is on the track (0 = main, 1 = relay) */
  car: 0 | 1;
  /** what the pit crew is doing */
  pitAction: "charge" | "pack" | "car" | null;
  spareSoc: number[];
  /** charge of the machine waiting at the pit (relay station) */
  idleSoc: number | null;
}

/** Maximum corner speed before the machine flies off the wall-guided course. A banked corner raises it. */
export function cornerSpeedLimit(m: MachineSpec, radius: number, bank = 0, factor = 1): number {
  if (!isFinite(radius)) return Infinity;
  // a reverse bank (negative) tips the machine outward: the limit drops, down to 15 % of a flat corner
  // tipping about the outer roller: a⊥·(h_cg − h_roller) = g⊥·span/2 with the bank folded in (same as the body model)
  const lever = Math.max(0.002, m.cgHeight - rollerHeightOf(m));
  // the stays bend in at high load (about 2 g at the limit of a flat corner)
  const q = (loadedHalfSpan(m, 2 * GRAVITY) * factor) / lever;
  const c = Math.cos(bank), sn = Math.sin(bank);
  const den = c - q * sn;
  if (den <= 0) return Infinity;
  const aLim = (GRAVITY * (q * c + sn)) / den;
  return aLim > 0 ? Math.sqrt(aLim * radius) : 0;
}

/** Heavier machines are harder to throw off the track on waves and jumps. */
function stability(m: MachineSpec): number {
  // mass dampers (moving weights) count by their share of the machine's mass
  const md = (m.massDampers ?? []).reduce((a, d) => a + d.massKg, 0);
  const absorb = Math.min(1, (m.damper ?? 0) + (md / totalMass(m)) * 8);
  return Math.sqrt(totalMass(m) / STABILITY_REF_MASS_KG) * (1 + DAMPER_GAIN * absorb);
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
  /** replace the list of part swaps (live view: the list grows while the session runs) */
  setChanges(changes: { at: number; machine: MachineSpec }[]): void;
}

export function createSimulator(setup: SimSetup): Simulator {
  let m = setup.machine;
  const cc = compileCourse(setup.course);
  let mass = totalMass(m);
  let G = m.gearRatio;
  let r = m.tireRadius;
  const record = setup.recordSamples ?? true;
  const baseCharger = activeCharger(setup.facilities);
  const charger = setup.chargeBoost && setup.chargeBoost !== 1 ? { ...baseCharger, amps: baseCharger.amps * setup.chargeBoost } : baseCharger;
  const packSpec = setup.machine.battery;
  let spares = sparesFor(charger, setup.spares ?? []);
  const twin = charger.twin && !!setup.relay;
  const cars: { m: MachineSpec; battery: BatteryState; temp: number }[] = [{ m, battery: { ...setup.battery }, temp: setup.motorTempC ?? AMBIENT_C }];
  if (twin && setup.relay) cars.push({ m: setup.relay.machine, battery: { ...setup.relay.battery }, temp: AMBIENT_C });
  let car: 0 | 1 = 0;
  let pitPlan: "charge" | "pack" | "car" | null = null;
  let swapT = 0;
  let swapIdx = -1;
  let packSwaps = 0;
  let carSwaps = 0;

  let battery: BatteryState = { ...setup.battery };
  let temp = setup.motorTempC ?? AMBIENT_C;
  let v = 0;
  let s = 0;
  let lap = 0;
  let segHint = 0;
  let prevSeg = -1;
  let peakRisk = 0;
  const prof: TrackProfile = buildProfile(setup.course);
  let bp = bodyParams(m);
  let body: BodyState = restBody(prof, bp, 0, 0);
  // part swaps while running (sorted by time); `applied` of them are in effect
  let changes = [...(setup.changes ?? [])].sort((a, b) => a.at - b.at);
  let applied = 0;
  /** the main machine gets new parts: it keeps its battery, position and speed */
  const swapParts = (spec: MachineSpec) => {
    if (car === 0) {
      m = spec;
      mass = totalMass(m);
      G = m.gearRatio;
      r = m.tireRadius;
      bp = bodyParams(m);
      body = restBody(prof, bp, body.X, 0);
    } else cars[0] = { ...cars[0], m: spec };
  };
  const outReasons: Partial<Record<OutReason, number>> = {};
  let lastOut: OutReason | null = null;
  let distance = 0;
  let runTime = 0;
  let maxSpeed = 0;
  let courseOuts = 0;
  let pitStops = 0;
  let tempMax = temp;
  let penalty = 0;
  let stallT = 0;
  let damperHits = 0;
  let damperHitV = 0;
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

  /** Course-out: count it, put the machine back (past a climb or gap) and serve the penalty. */
  const outNow = (why: OutReason) => {
    courseOuts++;
    outReasons[why] = (outReasons[why] ?? 0) + 1;
    lastOut = why;
    penalty = COURSE_OUT_PENALTY_S;
    stallT = 0;
    lapStartT = null;
    const at = roadAt(prof, body.X, body.hint);
    let idx = at.i;
    const sg = cc.segments[prof.seg[at.i]];
    if (why === "stall" || why === "gap" || sg.grade > 0.03 || !at.road) {
      // the marshal carries it past the climb / gap
      let endS = sg.end;
      const next = cc.segments[(prof.seg[at.i] + 1) % cc.segments.length];
      if (sg.minFlight > 0 || why === "gap") endS = next.end;
      idx = Math.floor((endS % prof.lapLength) / DS);
    }
    // ...and sets it down on the next flat, smooth stretch (never on a slope, a step or over a gap)
    const need = Math.round(0.12 / DS);
    let run = 0;
    for (let k = 0; k < prof.n; k++) {
      const j = (idx + k) % prof.n;
      const j2 = (j + 1) % prof.n;
      const flat = prof.road[j] && prof.smooth[j] && Math.abs(prof.Z[j2] - prof.Z[j]) < 0.12 * DS * 0.5;
      run = flat ? run + 1 : 0;
      if (run >= need) {
        idx = (j - need + 1 + prof.n) % prof.n;
        break;
      }
    }
    if (idx < at.i) lap++; // carried forward across the start line
    const x = prof.X[idx];
    body = restBody(prof, bp, x, 0);
    v = 0;
  };

  const step = (kind: Interval["kind"], dt: number) => {
    if (kind === "break") {
      mode = "break-charge";
      v = 0;
      pitPlan = null;
      current = battery.soc < 1 ? -charger.amps : 0;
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
      if (charger.auto) {
        if (!inPit) {
          pitStops++;
          inPit = true;
          // a charged relay machine or spare pack goes out at once; otherwise charge this one
          swapIdx = spares.reduce((bi, sp, i) => (sp.soc >= PIT_EXIT_SOC && (bi < 0 || sp.soc > spares[bi].soc) ? i : bi), -1);
          if (twin && cars[1 - car].battery.soc >= PIT_EXIT_SOC) {
            pitPlan = "car";
            swapT = CAR_SWAP_S;
          } else if (swapIdx >= 0) {
            pitPlan = "pack";
            swapT = PACK_SWAP_S;
          } else pitPlan = "charge";
        }
        mode = "pit-charge";
        current = 0;
        if (pitPlan === "charge") {
          current = -charger.amps;
          battery = stepBattery(m.battery, battery, current, dt);
          if (battery.soc >= PIT_EXIT_SOC) {
            inPit = false;
            pitPlan = null;
          }
        } else {
          swapT -= dt;
          if (swapT <= 0) {
            if (pitPlan === "pack") {
              const out = battery;
              battery = spares[swapIdx];
              spares = spares.map((sp, i) => (i === swapIdx ? out : sp));
              packSwaps++;
            } else {
              cars[car] = { m, battery, temp };
              car = car === 0 ? 1 : 0;
              ({ m, battery, temp } = cars[car]);
              mass = totalMass(m);
              G = m.gearRatio;
              r = m.tireRadius;
              bp = bodyParams(m);
              body = restBody(prof, bp, body.X, 0);
              carSwaps++;
            }
            inPit = false;
            pitPlan = null;
          }
        }
      } else {
        mode = "stopped-empty";
        current = 0;
      }
      temp = stepMotorTemp(m.motor, temp, 0, dt);
      lapStartT = null;
    } else {
      mode = "run";
      const here = roadAt(prof, body.X, body.hint);
      v = trackSpeed(body, here.slope);
      const omega = (Math.max(0, v) * G) / r;
      const out = motorOutput(m.motor, m.battery, battery, omega, temp);
      current = out.current;
      const drive = (out.torque * G * m.drivetrainEfficiency) / r;
      const si0 = here.i;
      const env = { driveForce: drive, kappa: prof.kappa[si0], bank: prof.bank[si0], scrub: prof.scrub[si0], cornerFactor: prof.cornerFactor[si0], rough: WASHBOARD_DRAG };
      const prevS = s;
      // settled on a smooth stretch (constant grade, both tyres down, not tipping): cheap 1-D step;
      // anywhere near a crest, hump, gap, valley or a tipping corner: full body dynamics in 1 ms steps
      const ahead = Math.ceil((Math.max(0, v) * dt * 1.5 + 0.1) / DS);
      let smoothAhead = dampersSettled(body, bp) && body.frontOn && body.rearOn && body.phi === 0 && Math.abs(body.th - here.slope) < 0.02 && Math.abs(body.om) < 0.5 && Math.abs(body.vz - body.vx * Math.tan(here.slope)) < 0.05;
      for (let k = -4; k <= ahead && smoothAhead; k++) if (!prof.smooth[(si0 + k + prof.n) % prof.n]) smoothAhead = false;
      const aLat = v * v * Math.abs(env.kappa);
      const lever = Math.max(0.002, m.cgHeight - rollerHeightOf(m));
      if (smoothAhead && aLat * lever < 0.85 * GRAVITY * Math.cos(env.bank) * loadedHalfSpan(m, aLat) * env.cornerFactor + GRAVITY * Math.sin(env.bank) * lever) {
        const g = here.slope;
        const normal = mass * GRAVITY * Math.cos(g);
        const resist =
          m.rollingResistance * normal +
          mass * GRAVITY * Math.sin(g) +
          0.5 * AIR_DENSITY * m.dragArea * v * v +
          m.bearingLoss * v +
          m.rollerFriction * mass * v * v * Math.abs(env.kappa) * (1 + (m.rollerThrust ?? 0)) +
          scrubDrag(m.tyreGrip ?? BODY.tyreMu, normal + mass * aLat * Math.tan(m.rollerThrust ?? 0), env.kappa) +
          (env.scrub > 0 ? WASHBOARD_DRAG * mass * v * v * env.scrub : 0);
        const v2 = v + ((drive - resist) / mass) * dt;
        const comp = (bp.m * GRAVITY * Math.cos(g)) / (2 * bp.k);
        const xRoad = body.X + (bp.hcg - comp) * Math.sin(g) + Math.max(0, (v + v2) / 2) * Math.cos(g) * dt;
        const keepHint = body.hint;
        body = restBody(prof, bp, xRoad, Math.max(v2, -0.5));
        body.hint = keepHint;
        body.tipRatio = aLat > 0 ? (aLat * lever) / (GRAVITY * loadedHalfSpan(m, aLat)) : 0;
      } else {
        const why = stepBody(prof, bp, body, dt, env);
        if (body.dHits) {
          damperHits += body.dHits;
          damperHitV = body.dHitV;
          body.dHits = 0;
          body.dHitV = 0;
        }
        if (why) outNow(why);
      }
      // lap / position bookkeeping from the horizontal run
      if (body.X >= prof.runLength) {
        body.X -= prof.runLength;
        body.hint = 0;
      }
      const at = roadAt(prof, body.X, body.hint);
      const frac = prof.X[at.i + 1] > prof.X[at.i] ? (body.X - prof.X[at.i]) / (prof.X[at.i + 1] - prof.X[at.i]) : 0;
      s = Math.min(prof.lapLength - 1e-9, (at.i + Math.max(0, Math.min(1, frac))) * DS);
      v = trackSpeed(body, at.slope);
      maxSpeed = Math.max(maxSpeed, v);
      let ds = s - prevS;
      if (ds < -prof.lapLength / 2) ds += prof.lapLength; // crossed the line
      if (penalty <= 0) {
        distance += Math.max(0, ds);
        runTime += dt;
      }
      // lap timing starts only at the start line (initial start) or a line crossing; laps interrupted by
      // a course-out, pit stop or break stay untimed until the next crossing
      if (lapStartT === null && prevS === 0 && lap === 0 && distance > 0 && distance < 0.5) lapStartT = clock;
      if (prevS > prof.lapLength * 0.8 && s < prof.lapLength * 0.2 && penalty <= 0) {
        lap++;
        segHint = 0;
        if (lapStartT !== null) {
          const lapT = clock + dt - lapStartT;
          lastLap = lapT;
          bestLap = bestLap === null ? lapT : Math.min(bestLap, lapT);
        }
        lapStartT = clock + dt;
      }
      peakRisk = Math.max(peakRisk, body.tipRatio * 0.95, body.phi / bp.rollCrit);
      // stuck on a climb or rolling back down it
      stallT = at.slope > 0.03 && v < 0.02 ? stallT + dt : 0;
      if (penalty <= 0 && (stallT > 1 || v < -0.08)) outNow("stall");
      battery = stepBattery(m.battery, battery, current, dt);
      temp = stepMotorTemp(m.motor, temp, out.copperLossW, dt);
      tempMax = Math.max(tempMax, temp);
    }
    // the charger's other slots: spare packs, then the machine waiting in the pit
    let used = current < 0 ? 1 : 0;
    for (let i = 0; i < spares.length; i++) {
      if (used >= charger.slots || spares[i].soc >= 1) continue;
      spares[i] = stepBattery(packSpec, spares[i], -charger.amps, dt);
      used++;
    }
    if (twin) {
      const o = cars[1 - car];
      if (used < charger.slots && o.battery.soc < 1) {
        o.battery = stepBattery(o.m.battery, o.battery, -charger.amps, dt);
        used++;
      }
      o.temp = stepMotorTemp(o.m.motor, o.temp, 0, dt);
    }
    clock += dt;
    sample();
  };
  /** batteries by machine (0 = main, 1 = relay), with the running one's live state */
  const batteryOf = (i: number) => (i === car ? battery : cars[i]?.battery ?? null);

  const advanceRaw = (kind: Interval["kind"], startMs: number, endMs: number) => {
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
  };

  return {
    advance(kind, startMs, endMs) {
      // split at part swaps: run up to each one, swap, go on
      let from = startMs;
      while (applied < changes.length && changes[applied].at < endMs) {
        const at = Math.max(from, changes[applied].at);
        advanceRaw(kind, from, at);
        swapParts(changes[applied].machine);
        applied++;
        from = at;
      }
      advanceRaw(kind, from, endMs);
    },
    setChanges(list) {
      changes = [...list].sort((a, b) => a.at - b.at);
      applied = Math.min(applied, changes.length);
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
      lift: Math.max(0, body.lift),
      pitchRel: body.th - roadAt(prof, body.X, body.hint).slope,
      roll: body.phi,
      airborne: !body.frontOn && !body.rearOn,
      brakeOn: body.brakeOn,
      damperLift: bp.dampers.map((d, j) => Math.max(0, (body.du[j] ?? d.lo) - d.lo)),
      damperHits,
      damperHitV,
      lastOut,
      car,
      pitAction: inPit ? pitPlan : null,
      spareSoc: spares.map((sp) => sp.soc),
      idleSoc: twin ? cars[1 - car].battery.soc : null,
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
      outReasons,
      motorTempMaxC: tempMax,
      battery: batteryOf(0)!,
      spares,
      relayBattery: twin ? batteryOf(1) : null,
      packSwaps,
      carSwaps,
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
export function feedLive(sim: Simulator, intervals: Interval[], budget?: { maxMs: number; now: () => number }): boolean {
  // with a budget (display only), a long catch-up — e.g. reopening the page 40 minutes into a session —
  // is spread over several frames in 10 s steps instead of freezing one frame. Returns true when caught up.
  const t0 = budget?.now() ?? 0;
  for (const iv of intervals) {
    for (;;) {
      const from = sim.fedUntil();
      const start = from === null ? iv.start : Math.max(iv.start, from);
      if (iv.end <= start) break;
      const end = budget ? Math.min(iv.end, start + 10_000) : iv.end;
      sim.advance(iv.kind, start, end);
      if (budget && budget.now() - t0 > budget.maxMs) return false;
    }
  }
  return true;
}
