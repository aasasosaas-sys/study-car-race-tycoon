/**
 * Time attack: a standing start with a fully charged battery, 4 laps as fast as the machine can.
 * The run is the normal deterministic simulation, so the same machine on the same course always gives the
 * same time (improve it by changing the setup). A compact trace (20 Hz) is kept to replay the run as a
 * ghost next to another run. Pure TypeScript (no React / three).
 */
import type { MachineSpec } from "../machines/types";
import type { Course } from "../circuits/course";
import { createSimulator, type SimMode, type SimState } from "../simulation/run";
import type { OutReason } from "../simulation/body";
import { SIM_VERSION } from "../config/sim";
import { courseGeometry } from "../circuits/geometry";

export const TA_LAPS = 4;
/** trace sample spacing [ms] */
export const TA_DT_MS = 50;
/** give up after this long (a machine that keeps flying off or cannot climb) */
const TA_LIMIT_MS = 180_000;
/** simulation chunk [ms] (lap times are measured to this) */
const STEP_MS = 10;

const MODES: SimMode[] = ["run", "course-out", "pit-charge", "stopped-empty", "break-charge"];
const OUTS: (OutReason | null)[] = [null, "wall", "air-corner", "landing", "flip", "gap", "stall"];

/** columnar, integer trace (small to store and send) */
export interface TaTrace {
  dt: number;
  /** distance along the lap [mm] */
  s: number[];
  lap: number[];
  /** index into MODES */
  m: number[];
  /** speed [mm/s] */
  v: number[];
  /** body lift [0.1 mm], pitch relative to the road and roll [mrad] */
  lift: number[];
  pr: number[];
  r: number[];
  /** course-outs so far, and the last reason (index into OUTS) */
  co: number[];
  lo: number[];
  air: number[];
  /** mass dampers (absent in older records): weight height above its stop [0.1 mm, highest unit], hits so far, last hit speed [mm/s] */
  dl?: number[];
  dh?: number[];
  dv?: number[];
}

export interface TaResult {
  simVersion: number;
  courseId: string;
  /** null = did not finish the 4 laps */
  totalMs: number | null;
  lapMs: number[];
  courseOuts: number;
  maxSpeed: number;
  trace: TaTrace;
}

export function runTimeAttack(machine: MachineSpec, course: Course): TaResult {
  const sim = createSimulator({ machine, course, battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
  const trace: TaTrace = { dt: TA_DT_MS, s: [], lap: [], m: [], v: [], lift: [], pr: [], r: [], co: [], lo: [], air: [], dl: [], dh: [], dv: [] };
  const lapMs: number[] = [];
  let lastLap = 0;
  let lastLapAt = 0;
  let maxSpeed = 0;
  let t = 0;
  let totalMs: number | null = null;
  const push = (st: SimState) => {
    trace.s.push(Math.round(st.s * 1000));
    trace.lap.push(st.lap);
    trace.m.push(Math.max(0, MODES.indexOf(st.mode)));
    trace.v.push(Math.round(st.v * 1000));
    trace.lift.push(Math.round(st.lift * 10_000));
    trace.pr.push(Math.round(st.pitchRel * 1000));
    trace.r.push(Math.round(st.roll * 1000));
    trace.co.push(st.courseOuts);
    trace.lo.push(Math.max(0, OUTS.indexOf(st.lastOut)));
    trace.air.push(st.airborne ? 1 : 0);
    trace.dl!.push(Math.round(Math.max(0, ...(st.damperLift ?? [0])) * 10_000));
    trace.dh!.push(st.damperHits ?? 0);
    trace.dv!.push(Math.round((st.damperHitV ?? 0) * 1000));
  };
  push(sim.state());
  while (t < TA_LIMIT_MS) {
    sim.advance("study", t, t + STEP_MS);
    t += STEP_MS;
    const st = sim.state();
    maxSpeed = Math.max(maxSpeed, st.v);
    if (st.lap > lastLap) {
      lapMs.push(t - lastLapAt);
      lastLapAt = t;
      lastLap = st.lap;
      if (st.lap >= TA_LAPS) {
        totalMs = t;
        push(st);
        break;
      }
    }
    if (t % TA_DT_MS === 0) push(st);
  }
  return { simVersion: SIM_VERSION, courseId: course.id, totalMs, lapMs, courseOuts: sim.state().courseOuts, maxSpeed, trace };
}

/**
 * The state of a recorded run at time tMs, for the 3D view (positions interpolated between samples;
 * after the finish the machine rolls to a stop just past the line).
 */
export function traceState(tr: TaTrace, tMs: number, lapLength: number): SimState {
  const n = tr.s.length;
  const f = Math.max(0, tMs / tr.dt);
  const i = Math.min(n - 1, Math.floor(f));
  const j = Math.min(n - 1, i + 1);
  const a = f - i;
  const d0 = tr.lap[i] * lapLength + tr.s[i] / 1000;
  const d1 = tr.lap[j] * lapLength + tr.s[j] / 1000;
  // a course-out puts the machine back further along: no smooth slide across that jump
  const jump = tr.m[i] !== tr.m[j] || Math.abs(d1 - d0) > 1;
  let dist = jump ? d0 : d0 + (d1 - d0) * Math.min(1, a);
  let v = tr.v[i] / 1000;
  if (f > n - 1) {
    // finished: coast and stop within ~0.4 m
    const over = (f - (n - 1)) * (tr.dt / 1000);
    const v0 = tr.v[n - 1] / 1000;
    const decel = Math.max(0.5, (v0 * v0) / (2 * 0.4));
    const tt = Math.min(over, v0 / decel);
    dist += v0 * tt - 0.5 * decel * tt * tt;
    v = Math.max(0, v0 - decel * over);
  }
  const lap = Math.floor(dist / lapLength);
  return {
    clock: tMs / 1000,
    mode: MODES[tr.m[i]] ?? "run",
    lap,
    s: dist - lap * lapLength,
    v,
    soc: 1,
    tempC: 25,
    current: 0,
    distanceM: dist,
    bestLapS: null,
    lastLapS: null,
    courseOuts: tr.co[i],
    pitStops: 0,
    lift: tr.lift[i] / 10_000,
    pitchRel: tr.pr[i] / 1000,
    roll: tr.r[i] / 1000,
    damperLift: tr.dl ? [tr.dl[i] / 10_000, tr.dl[i] / 10_000] : undefined,
    damperHits: tr.dh?.[i],
    damperHitV: tr.dv ? tr.dv[i] / 1000 : undefined,
    airborne: tr.air[i] === 1,
    brakeOn: false,
    lastOut: OUTS[tr.lo[i]] ?? null,
    car: 0,
    pitAction: null,
    spareSoc: [],
    idleSoc: null,
  };
}

export function lapLengthOf(course: Course): number {
  return courseGeometry(course).lapLength;
}

/** "12.345" style seconds */
export function fmtMs(ms: number | null): string {
  return ms == null ? "--" : (ms / 1000).toFixed(3);
}
