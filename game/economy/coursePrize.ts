/**
 * Course prize money (pure): on top of the guaranteed study reward, every lap the machine actually
 * finished while studying pays coins. A lap pays by its length × the course multiplier (harder courses
 * pay more per lap), so a faster, well-tuned machine that keeps running earns more.
 *
 *   prize = laps × lapLength × LAP_COIN_PER_M × course multiplier
 */
import type { Course } from "../circuits/course";
import { courseGeometry } from "../circuits/geometry";

/** Reward multiplier per course id (difficulty). Unknown courses pay no prize. */
export const COURSE_PRIZE: Record<string, number> = {
  // same rule as the course judge: 1 + 1.5 × difficulty (reference machines, body physics, 2026-11-30)
  "training-circuit": 1.0,
  "blue-line-2015": 1.1,
  "station-champ-mock": 1.15,
  "wave-oval": 1.2,
  "cross-eight": 1.25,
  "dragon-speedway": 1.3,
  "grand-prix": 1.4,
  "hurricane-spiral": 1.55,
  "grand-finale": 1.75,
  "eiger-climb": 1.8,
  "athletic-tower": 2.15,
};

export function prizeMultiplier(course: Pick<Course, "id"> & { prizeMultiplier?: number }): number {
  return COURSE_PRIZE[course.id] ?? course.prizeMultiplier ?? 1;
}

/** Difficulty stars (1–5) shown on the course screen. */
export function difficultyStars(course: Pick<Course, "id"> & { prizeMultiplier?: number }): number {
  return Math.max(1, Math.min(5, Math.round((prizeMultiplier(course) - 1) / 0.28) + 1));
}

/** Share of laps finished without a course-out (0..1). No laps → 0. (Used by the course judge.) */
export function cleanRatio(laps: number, courseOuts: number): number {
  if (laps <= 0) return 0;
  return Math.max(0, Math.min(1, (laps - courseOuts) / laps));
}

/** Lap prize: coins per metre of a finished lap, before the course multiplier. */
export const LAP_COIN_PER_M = 0.03;

/** Coins one finished lap pays on this course (longer and harder courses pay more per lap). */
export function coinsPerLap(course: Course & { prizeMultiplier?: number }): number {
  return courseGeometry(course).lapLength * LAP_COIN_PER_M * prizeMultiplier(course);
}

export interface CoursePrize {
  coins: number;
  multiplier: number;
  laps: number;
  perLap: number;
}

/** Prize for the laps actually run in the session: laps × coins per lap (rounded down at the end). `bonus` from research. */
export function lapPrize(course: Course & { prizeMultiplier?: number }, laps: number, bonus = 1): CoursePrize {
  const perLap = coinsPerLap(course) * bonus;
  const n = Math.max(0, Math.floor(laps));
  return { coins: Math.floor(n * perLap + 1e-9), multiplier: prizeMultiplier(course), laps: n, perLap };
}
