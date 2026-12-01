import { describe, expect, it } from "vitest";
import { confirmSession } from "@/game/session/confirm";
import { correctRecord, logStudyMs, trimLog } from "@/game/session/correct";
import { newProfile } from "@/game/player/profile";
import { MACHINE_001 } from "@/game/machines/catalog";
import { TRAINING_CIRCUIT } from "@/game/circuits/catalog";
import type { StudySessionLog } from "@/game/study/timer";

const MIN = 60_000;
const T0 = Date.UTC(2026, 10, 30, 1, 0); // 10:00 JST
const tz = -540;
const log = (id: string, events: [string, number][]): StudySessionLog => ({ id, mode: "free", events: events.map(([type, m]) => ({ type: type as never, at: T0 + m * MIN })) });
const args = { machine: MACHINE_001, course: TRAINING_CIRCUIT, tzOffsetMinutes: tz };

describe("trimLog (correct before confirming)", () => {
  it("ends the log where the study time reaches the target, across breaks", () => {
    // 30 min study, 10 min break, then the timer was left on for 3 hours
    const l = log("a", [["start", 0], ["pause", 30], ["resume", 40]]);
    const now = T0 + 220 * MIN;
    expect(logStudyMs(l, now)).toBe(210 * MIN);
    const t = trimLog(l, 45 * MIN, now);
    expect(t.events.at(-1)).toEqual({ type: "end", at: T0 + 55 * MIN });
    expect(logStudyMs(t, now)).toBe(45 * MIN);
    const out = confirmSession({ ...args, profile: newProfile(), log: t, now });
    expect(out.record!.studyMs).toBe(45 * MIN);
    expect(out.record!.studyCoins).toBe(450);
    expect(out.record!.endedAt).toBe(T0 + 55 * MIN);
  });

  it("a target longer than what was studied changes nothing", () => {
    const l = log("b", [["start", 0]]);
    expect(trimLog(l, 90 * MIN, T0 + 20 * MIN)).toBe(l);
  });
});

describe("correctRecord (after confirming)", () => {
  // one 130 min session, computed once (the race of 2 hours takes a while on slow CI machines)
  let cached: ReturnType<typeof confirmSession> | null = null;
  const long = () => (cached ??= confirmSession({ ...args, profile: newProfile(), log: log("c", [["start", 0], ["end", 130]]), now: T0 + 130 * MIN }));

  it("only shortens, and takes back what the extra time earned", () => {
    const o = long();
    const rec = o.record!;
    expect(rec.unlocked).toContain("daily-120");
    expect(correctRecord(o.profile, "c", 140 * MIN, tz).ok).toBe(false);
    const c = correctRecord(o.profile, "c", 40 * MIN, tz);
    if (!c.ok) throw new Error(c.error);
    const r2 = c.profile.history[0];
    expect(r2.studyMs).toBe(40 * MIN);
    expect(r2.correctedFromMs).toBe(130 * MIN);
    expect(r2.studyCoins).toBe(Math.floor((rec.studyCoins! * 40) / 130));
    expect(c.profile.wallet.coins).toBe(o.profile.wallet.coins - c.coinsBack);
    expect(c.profile.lifetimeStudyMs).toBe(40 * MIN);
    expect(c.profile.day.studyMs).toBe(40 * MIN);
    // 60 min medal and 120 min box no longer reached: taken back (still unused); 15 / 30 min kept
    expect(c.profile.wallet.medals).toBe(o.profile.wallet.medals - 1);
    expect(c.profile.inventory["special-parts-box"] ?? 0).toBe((o.profile.inventory["special-parts-box"] ?? 0) - 1);
    expect(c.profile.inventory["parts-box"]).toBe(o.profile.inventory["parts-box"]);
    expect(c.profile.day.claimed).toEqual(["daily-15", "daily-30"]);
    expect(r2.unlocked).toEqual(["daily-15", "daily-30"]);
  });

  it("keeps a reward that was already used, and reports it", () => {
    const o = long();
    const used = { ...o.profile, inventory: { ...o.profile.inventory, "special-parts-box": 0 } };
    const c = correctRecord(used, "c", 40 * MIN, tz);
    if (!c.ok) throw new Error(c.error);
    expect(c.alreadyUsed).toContain("特別パーツ箱");
  });
});
