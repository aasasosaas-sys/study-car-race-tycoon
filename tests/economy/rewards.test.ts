import { describe, expect, it } from "vitest";
import { coinsForStudyMs, computeSessionReward, dayKey, researchTenthsForStudyMs } from "@/game/economy/rewards";

const MIN = 60_000;
const none = new Set<string>();

describe("study rewards", () => {
  it("10 coins and 0.1 research per minute", () => {
    expect(coinsForStudyMs(60 * MIN)).toBe(600);
    expect(researchTenthsForStudyMs(60 * MIN)).toBe(60); // 6.0 points
  });

  it("carries fractions over between sessions (no loss when split)", () => {
    const whole = computeSessionReward({ sessionStudyMs: 61 * 1000 * 3, lifetimeBeforeMs: 0, dayBeforeMs: 0, dailyClaimed: none, lifetimeClaimed: none });
    let lifetime = 0;
    let coins = 0;
    for (let i = 0; i < 3; i++) {
      const r = computeSessionReward({ sessionStudyMs: 61_000, lifetimeBeforeMs: lifetime, dayBeforeMs: lifetime, dailyClaimed: none, lifetimeClaimed: none });
      coins += r.coins;
      lifetime += 61_000;
    }
    expect(coins).toBe(whole.coins);
    expect(coins).toBe(30); // 3.05 min -> 30 coins, the 0.5 is carried, not lost
  });

  it("unlocks daily milestones once", () => {
    const r1 = computeSessionReward({ sessionStudyMs: 31 * MIN, lifetimeBeforeMs: 0, dayBeforeMs: 0, dailyClaimed: none, lifetimeClaimed: none });
    expect(r1.dailyUnlocked).toEqual(["daily-15", "daily-30"]);
    const r2 = computeSessionReward({ sessionStudyMs: 30 * MIN, lifetimeBeforeMs: 31 * MIN, dayBeforeMs: 31 * MIN, dailyClaimed: new Set(r1.dailyUnlocked), lifetimeClaimed: none });
    expect(r2.dailyUnlocked).toEqual(["daily-60"]);
  });

  it("unlocks lifetime milestones from the cumulative total", () => {
    const r = computeSessionReward({ sessionStudyMs: 2 * MIN, lifetimeBeforeMs: 10 * 60 * MIN - MIN, dayBeforeMs: 0, dailyClaimed: none, lifetimeClaimed: none });
    expect(r.lifetimeUnlocked).toEqual(["life-10h"]);
  });
});

describe("dayKey", () => {
  it("uses the given local timezone offset", () => {
    const t = Date.UTC(2026, 10, 30, 16, 0); // 2026-11-30 16:00 UTC = 2026-12-01 01:00 JST
    expect(dayKey(t, -540)).toBe("2026-12-01");
    expect(dayKey(t, 0)).toBe("2026-11-30");
  });
});
