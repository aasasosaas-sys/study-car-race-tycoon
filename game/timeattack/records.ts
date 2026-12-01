/**
 * Time-attack records kept in the profile (so they sync with the account): per course the best 4-lap run
 * with its lap times, the fastest single lap, how many runs / finishes, and the latest runs.
 * Time attack has nothing to do with studying: these come only from the time-attack mode.
 */
import type { Profile } from "../player/profile";
import type { TaResult } from "./run";

export interface TaAttempt {
  /** null = did not finish the 4 laps */
  totalMs: number | null;
  lapMs: number[];
  machineId: string;
  courseOuts: number;
  at: number;
  /** this run set a new best */
  best: boolean;
  simVersion: number;
}

export interface TaRecord {
  /** course name, kept for courses that are not built in (friends' shared courses) */
  name?: string;
  best: { totalMs: number; lapMs: number[]; machineId: string; at: number; simVersion: number } | null;
  /** fastest single lap in any run (with the machine it was set with) */
  bestLap: { ms: number; machineId: string; at: number } | null;
  attempts: number;
  finishes: number;
  /** newest first */
  history: TaAttempt[];
}

export const TA_HISTORY = 20;

const empty = (): TaRecord => ({ best: null, bestLap: null, attempts: 0, finishes: 0, history: [] });

/** Adds one time-attack run to the profile's records (pure). */
export function addTimeAttack(p: Profile, courseId: string, r: TaResult, machineId: string, at: number, name?: string): { profile: Profile; newBest: boolean } {
  const rec = { ...empty(), ...(p.timeAttack?.[courseId] ?? {}) };
  // a run from another simulation version is not comparable: it starts a fresh best
  const sameRules = !rec.best || rec.best.simVersion === r.simVersion;
  const newBest = r.totalMs != null && (!rec.best || !sameRules || r.totalMs < rec.best.totalMs);
  const fastestLap = r.lapMs.length ? Math.min(...r.lapMs) : null;
  const next: TaRecord = {
    ...(name ? { name } : {}),
    best: newBest && r.totalMs != null ? { totalMs: r.totalMs, lapMs: r.lapMs, machineId, at, simVersion: r.simVersion } : rec.best,
    bestLap: fastestLap != null && (!rec.bestLap || !sameRules || fastestLap < rec.bestLap.ms) ? { ms: fastestLap, machineId, at } : rec.bestLap,
    attempts: rec.attempts + 1,
    finishes: rec.finishes + (r.totalMs != null ? 1 : 0),
    history: [{ totalMs: r.totalMs, lapMs: r.lapMs, machineId, courseOuts: r.courseOuts, at, best: newBest, simVersion: r.simVersion }, ...rec.history].slice(0, TA_HISTORY),
  };
  return { profile: { ...p, timeAttack: { ...(p.timeAttack ?? {}), [courseId]: next } }, newBest };
}
