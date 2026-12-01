import { describe, expect, it } from "vitest";
import { cleanRatio, coinsPerLap, COURSE_PRIZE, difficultyStars, lapPrize, LAP_COIN_PER_M, prizeMultiplier } from "../../game/economy/coursePrize";
import { courseGeometry } from "../../game/circuits/geometry";
import { COURSES } from "../../game/circuits/catalog";

describe("course prize", () => {
  it("every course has a multiplier and harder (later-unlocked) courses never pay less", () => {
    for (const c of COURSES) expect(COURSE_PRIZE[c.id], c.id).toBeGreaterThanOrEqual(1);
    const byUnlock = [...COURSES].sort((a, b) => (a.unlockHours ?? 0) - (b.unlockHours ?? 0));
    expect(prizeMultiplier(byUnlock[0])).toBe(1);
    expect(prizeMultiplier(byUnlock[byUnlock.length - 1])).toBe(Math.max(...Object.values(COURSE_PRIZE)));
  });

  it("pays per lap run: laps × lap length × rate × multiplier", () => {
    const training = COURSES.find((c) => c.id === "training-circuit")!;
    const tower = COURSES.find((c) => c.id === "athletic-tower")!;
    expect(coinsPerLap(training)).toBeCloseTo(courseGeometry(training).lapLength * LAP_COIN_PER_M, 9);
    expect(coinsPerLap(tower)).toBeCloseTo(courseGeometry(tower).lapLength * LAP_COIN_PER_M * prizeMultiplier(tower), 9);
    const p = lapPrize(training, 100);
    expect(p.laps).toBe(100);
    expect(p.coins).toBe(Math.floor(100 * coinsPerLap(training) + 1e-9));
    expect(lapPrize(training, 200).coins).toBeGreaterThan(p.coins); // more laps, more coins
    expect(lapPrize(training, 0).coins).toBe(0);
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
