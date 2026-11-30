import { COURSES } from "./catalog";
import { customCourse } from "../custom/registry";
import type { Course } from "./course";
import type { Profile } from "../player/profile";

const HOUR_MS = 3_600_000;

export function isCourseUnlocked(course: Course, p: Pick<Profile, "lifetimeStudyMs">): boolean {
  return p.lifetimeStudyMs >= (course.unlockHours ?? 0) * HOUR_MS;
}

/** Study time still needed to unlock [ms] (0 when unlocked). */
export function msUntilUnlock(course: Course, p: Pick<Profile, "lifetimeStudyMs">): number {
  return Math.max(0, (course.unlockHours ?? 0) * HOUR_MS - p.lifetimeStudyMs);
}

/** Pure: switch the selected course. */
export function selectCourse(p: Profile, id: string): { ok: true; profile: Profile } | { ok: false; error: string } {
  const c = COURSES.find((x) => x.id === id) ?? customCourse(id)?.course;
  if (!c) return { ok: false, error: "そのコースはありません" };
  if (!isCourseUnlocked(c, p)) return { ok: false, error: `累計 ${c.unlockHours} 時間の勉強で解放されます` };
  return { ok: true, profile: { ...p, courseId: id } };
}
