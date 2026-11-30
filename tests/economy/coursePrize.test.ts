import { describe, expect, it } from "vitest";
import { cleanRatio, COURSE_PRIZE, coursePrize, difficultyStars, prizeMultiplier } from "../../game/economy/coursePrize";
import { COURSES } from "../../game/circuits/catalog";

describe("course prize", () => {
  it("every course has a multiplier and harder (later-unlocked) courses never pay less", () => {
    for (const c of COURSES) expect(COURSE_PRIZE[c.id], c.id).toBeGreaterThanOrEqual(1);
    const byUnlock = [...COURSES].sort((a, b) => (a.unlockHours ?? 0) - (b.unlockHours ?? 0));
    expect(prizeMultiplier(byUnlock[0])).toBe(1);
    expect(prizeMultiplier(byUnlock[byUnlock.length - 1])).toBe(Math.max(...Object.values(COURSE_PRIZE)));
  });

  it("pays study × (multiplier − 1) × clean-lap ratio", () => {
    expect(coursePrize(600, { id: "athletic-tower" }, { laps: 100, courseOuts: 0 }).coins).toBe(900);
    expect(coursePrize(600, { id: "athletic-tower" }, { laps: 100, courseOuts: 50 }).coins).toBe(450);
    expect(coursePrize(600, { id: "training-circuit" }, { laps: 100, courseOuts: 0 }).coins).toBe(0);
  });

  it("flying off more often than finishing laps earns no prize", () => {
    expect(cleanRatio(10, 30)).toBe(0);
    expect(cleanRatio(0, 0)).toBe(0);
  });

  it("stars run 1..5", () => {
    expect(difficultyStars({ id: "training-circuit" })).toBe(1);
    expect(difficultyStars({ id: "athletic-tower" })).toBe(5);
  });
});
