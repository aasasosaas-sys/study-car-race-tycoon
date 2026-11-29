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
 */
import type { Interval } from "../study/timer";
import { compileCourse, segmentAt, type Course } from "../circuits/course";
import { totalMass, type BatteryState, type MachineSpec } from "../machines/types";
import { AMBIENT_C, motorOutput, packOcv, stepBattery, stepMotorTemp } from "../physics/powertrain";
import {
  AIR_DENSITY,
  AUTO_PIT_CHARGER_AMPS,
  BASIC_CHARGER_AMPS,
  CORNER_GRIP_FACTOR,
  COURSE_OUT_PENALTY_S,
  GRAVITY,
  PIT_EXIT_SOC,
  SAMPLE_INTERVAL_S,
  SIM_DT,
  SIM_VERSION,
} from "../config/sim";

export type SimMode = "run" | "course-out" | "pit-charge" | "stopped-empty" | "break-charge";

export interface Facilities {
  autoPitCharger: boolean;
}

export interface SimInput {
  machine: MachineSpec;
  course: Course;
  intervals: Interval[];
  battery: BatteryState;
  facilities: Facilities;
  /** Motor temperature at the start [°C] */
  motorTempC?: number;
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
  motorTempMaxC: number;
  battery: BatteryState;
  samples: SimSample[];
}

/** Maximum corner speed before the machine flies off the wall-guided course. */
export function cornerSpeedLimit(m: MachineSpec, radius: number): number {
  if (!isFinite(radius)) return Infinity;
  const aLim = (GRAVITY * CORNER_GRIP_FACTOR * (m.rollerSpan / 2)) / m.cgHeight;
  return Math.sqrt(aLim * radius);
}

export function simulate(input: SimInput): SimResult {
  const m = input.machine;
  const cc = compileCourse(input.course);
  const mass = totalMass(m);
  const G = m.gearRatio;
  const r = m.tireRadius;

  let battery: BatteryState = { ...input.battery };
  let temp = input.motorTempC ?? AMBIENT_C;
  let v = 0;
  let s = 0;
  let lap = 0;
  let segHint = 0;
  let distance = 0;
  let runTime = 0;
  let maxSpeed = 0;
  let courseOuts = 0;
  let pitStops = 0;
  let tempMax = temp;
  let penalty = 0;
  let inPit = false;
  let lapStartT: number | null = null;
  let bestLap: number | null = null;
  let lastLap: number | null = null;
  let current = 0;
  let mode: SimMode = "run";

  const samples: SimSample[] = [];
  const t0 = input.intervals.length ? input.intervals[0].start : 0;
  let nextSample = 0;
  let clock = 0; // seconds since t0 (advances through gaps between intervals too)

  const sample = () => {
    while (clock + 1e-9 >= nextSample) {
      samples.push({ t: nextSample, mode, lap, s, v, soc: battery.soc, tempC: temp, current });
      nextSample += SAMPLE_INTERVAL_S;
    }
  };

  const flat = () => {
    const out = motorOutput(m.motor, m.battery, battery, (v * G) / r, temp);
    return battery.soc <= 0 || out.terminalVoltage < m.battery.cutoffVoltage || packOcv(m.battery, battery) < m.battery.cutoffVoltage;
  };

  for (const iv of input.intervals) {
    const ivStart = (iv.start - t0) / 1000;
    if (ivStart > clock) {
      // gap between intervals (session ended and restarted): machine parked, motor cools
      temp = stepMotorTemp(m.motor, temp, 0, ivStart - clock);
      clock = ivStart;
      v = 0;
    }
    const duration = (iv.end - iv.start) / 1000;
    const steps = Math.floor(duration / SIM_DT);
    const rem = duration - steps * SIM_DT;
    for (let k = 0; k <= steps; k++) {
      const dt = k < steps ? SIM_DT : rem;
      if (dt <= 0) continue;

      if (iv.kind === "break") {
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
        if (input.facilities.autoPitCharger) {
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
          m.rollingResistance * normal +
          mass * GRAVITY * Math.sin(seg.grade) +
          0.5 * AIR_DENSITY * m.dragArea * v * v +
          m.bearingLoss * v;
        if (isFinite(seg.radius)) resist += m.rollerFriction * ((mass * v * v) / seg.radius);
        v = Math.max(0, v + ((drive - resist) / mass) * dt);
        maxSpeed = Math.max(maxSpeed, v);
        const ds = v * dt;
        s += ds;
        distance += ds;
        runTime += dt;
        if (lapStartT === null) lapStartT = clock;
        if (s >= cc.lapLength) {
          s -= cc.lapLength;
          lap++;
          segHint = 0;
          const lapT = clock + dt - (lapStartT ?? clock);
          if (lapStartT !== null) {
            lastLap = lapT;
            bestLap = bestLap === null ? lapT : Math.min(bestLap, lapT);
          }
          lapStartT = clock + dt;
        }
        if (v > cornerSpeedLimit(m, seg.radius)) {
          courseOuts++;
          penalty = COURSE_OUT_PENALTY_S;
          v = 0;
          lapStartT = null;
        }
        battery = stepBattery(m.battery, battery, current, dt);
        temp = stepMotorTemp(m.motor, temp, out.copperLossW, dt);
        tempMax = Math.max(tempMax, temp);
      }
      clock += dt;
      sample();
    }
  }

  return {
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
    motorTempMaxC: tempMax,
    battery,
    samples,
  };
}
