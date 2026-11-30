/**
 * Course prize money (pure): on top of the guaranteed study reward, harder courses pay a bonus,
 * scaled by how cleanly the machine actually ran (laps without flying off). Study stays the core
 * income; tuning a machine to finish a hard course is how you earn more.
 *
 *   prize = studyCoins × (course multiplier − 1) × clean-lap ratio
 */
import type { Course } from "../circuits/course";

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

/** Share of laps finished without a course-out (0..1). No laps → 0. */
export function cleanRatio(laps: number, courseOuts: number): number {
  if (laps <= 0) return 0;
  return Math.max(0, Math.min(1, (laps - courseOuts) / laps));
}

export interface CoursePrize {
  coins: number;
  multiplier: number;
  cleanRatio: number;
}

export function coursePrize(studyCoins: number, course: Pick<Course, "id"> & { prizeMultiplier?: number }, sim: { laps: number; courseOuts: number }): CoursePrize {
  const multiplier = prizeMultiplier(course);
  const ratio = cleanRatio(sim.laps, sim.courseOuts);
  // tiny epsilon: 600 × 0.15 must give 90, not 89.999… → 89
  return { coins: Math.floor(studyCoins * (multiplier - 1) * ratio + 1e-9), multiplier, cleanRatio: ratio };
}
