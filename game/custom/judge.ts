/**
 * Course judge (pure, deterministic): four fixed reference machines run the course for 5 minutes
 * each; the harder it is for them to finish laps without flying off, the higher the prize multiplier.
 * The server can rerun the same judge on the stored layout, so the multiplier is not a client claim.
 *
 *   difficulty = 1 − weighted mean of the reference clean-lap ratios
 *   multiplier = 1 + 1.5 × difficulty  (max ×2.5)
 *   nobody finishes → saved anyway as "unverified", multiplier capped at ×2.0
 */
import { closeLoop, findOverlaps } from "../circuits/close";
import type { Course, Segment } from "../circuits/course";
import { courseGeometry } from "../circuits/geometry";
import { cleanRatio } from "../economy/coursePrize";
import { MACHINE_001 } from "../machines/catalog";
import { buildMachine } from "../parts/build";
import { STARTER_PARTS } from "../parts/catalog";
import { simulate } from "../simulation/run";
import type { JudgeResult } from "./types";

export const JUDGE_VERSION = 1;

/** Fixed reference builds (independent of what the player owns). */
export const REFERENCE_BUILDS: { id: string; label: string; weight: number; parts: Record<string, string> }[] = [
  { id: "starter", label: "初期マシン", weight: 0.3, parts: {} },
  { id: "speed", label: "スピード型", weight: 0.25, parts: { motor: "motor-speed", gear: "gear-3.5", roller: "roller-bearing", bearing: "bearing-620" } },
  { id: "climber", label: "パワー＆ブレーキ型", weight: 0.25, parts: { motor: "motor-torque", gear: "gear-5.0", brake: "brake-soft", damper: "damper-ball-link", tire: "tire-sponge", plate: "plate-frp", roller: "roller-wide", bearing: "bearing-620" } },
  { id: "tuned", label: "上級チューン", weight: 0.2, parts: { motor: "motor-hyper", brake: "brake-mid", damper: "damper-heavy", tire: "tire-low", plate: "plate-frp", roller: "roller-wide", bearing: "bearing-620" } },
];

const JUDGE_MS = 5 * 60_000;

/** Build the playable course from the player's layout (optionally auto-closed). */
export function assembleCourse(id: string, name: string, layout: Segment[], autoClose: boolean): { segments: Segment[]; error: string | null } {
  if (!autoClose) return { segments: layout, error: null };
  try {
    return { segments: closeLoop(layout, { radius: 0.5, homeStraight: 0.6 }), error: null };
  } catch (e) {
    return { segments: layout, error: e instanceof Error ? e.message : String(e) };
  }
}

export function judgeCourse(course: Course, now: number): JudgeResult {
  const warnings: string[] = [];
  const g = courseGeometry(course);
  if (g.closureError > 0.01 || g.headingError > 0.01) warnings.push(`周回が閉じていません（ずれ ${(g.closureError * 100).toFixed(0)}cm）。スタートで瞬間移動します`);
  if (findOverlaps(course.segments).length) warnings.push("走路が同じ高さで重なっています（立体交差は7cm以上の高さが必要）");
  if (g.lapLength < 4) warnings.push("1周が短すぎます（4m未満）");

  const runs = REFERENCE_BUILDS.map((b) => {
    const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...b.parts });
    const r = simulate({ machine: m, course, intervals: [{ kind: "study", start: 0, end: JUDGE_MS }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
    return { build: b.id, label: b.label, laps: r.laps, courseOuts: r.courseOuts, cleanRatio: cleanRatio(r.laps, r.courseOuts), bestLapS: r.bestLapS };
  });
  const weightSum = REFERENCE_BUILDS.reduce((a, b) => a + b.weight, 0);
  const mean = runs.reduce((a, r, i) => a + r.cleanRatio * REFERENCE_BUILDS[i].weight, 0) / weightSum;
  const difficulty = Math.max(0, Math.min(1, 1 - mean));
  const verified = runs.some((r) => r.cleanRatio > 0 && r.laps > 0);
  let multiplier = 1 + 1.5 * difficulty;
  if (!verified) {
    multiplier = Math.min(multiplier, 2.0);
    warnings.push("基準のマシンは1台も完走できませんでした（完走未確認として保存できます。賞金は最大×2.0）");
  }
  // a course that does not close or overlaps itself pays no prize
  if (g.closureError > 0.01 || g.headingError > 0.01) multiplier = 1;
  return { version: JUDGE_VERSION, difficulty, multiplier: Math.round(multiplier * 100) / 100, verified, runs, warnings, judgedAt: now };
}
