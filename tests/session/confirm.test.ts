import { describe, expect, it } from "vitest";
import { confirmSession } from "@/game/session/confirm";
import { batteryAt, newProfile } from "@/game/player/profile";
import { MACHINE_001 } from "@/game/machines/catalog";
import { CROSS_EIGHT, TRAINING_CIRCUIT } from "@/game/circuits/catalog";
import { courseGeometry } from "@/game/circuits/geometry";
import { createSimulator, feedLive, simulate } from "@/game/simulation/run";
import { buildIntervals, type StudySessionLog } from "@/game/study/timer";

const MIN = 60_000;
const T0 = Date.UTC(2026, 10, 30, 1, 0); // 10:00 JST

const log = (id: string, events: [string, number][]): StudySessionLog => ({
  id,
  mode: "free",
  events: events.map(([type, m]) => ({ type: type as never, at: T0 + m * MIN })),
});

describe("confirmSession", () => {
  const args = { machine: MACHINE_001, course: TRAINING_CIRCUIT, tzOffsetMinutes: -540 };

  it("every lap run pays coins on top of the study reward", () => {
    const l = log("p", [["start", 0], ["end", 60]]);
    const easy = confirmSession({ ...args, profile: newProfile(), log: l, now: T0 + 60 * MIN });
    const hard = confirmSession({ ...args, course: CROSS_EIGHT, profile: newProfile(), log: l, now: T0 + 60 * MIN });
    for (const o of [easy, hard]) {
      const r = o.record!;
      expect(r.studyCoins).toBe(600);
      expect(r.prizeLaps).toBe(r.laps);
      expect(r.prizeCoins).toBe(Math.floor(r.laps * r.coinsPerLap! + 1e-9));
      expect(r.prizeCoins).toBeGreaterThan(0);
      expect(o.profile.wallet.coins).toBe(4500 + 600 + r.prizeCoins!);
    }
  });

  it("rewards study time, runs the race and records history", () => {
    const out = confirmSession({ ...args, profile: newProfile(), log: log("a", [["start", 0], ["pause", 30], ["resume", 35], ["end", 65]]), now: T0 + 65 * MIN });
    expect(out.alreadyConfirmed).toBe(false);
    expect(out.record?.studyMs).toBe(60 * MIN);
    expect(out.record?.breakMs).toBe(5 * MIN);
    expect(out.profile.wallet.coins).toBe(4500 + 600 + out.record!.prizeCoins!);
    expect(out.profile.wallet.researchTenths).toBe(60);
    expect(out.profile.wallet.medals).toBe(1); // daily-60
    expect(out.profile.inventory["material-box"]).toBe(1);
    expect(out.profile.inventory["parts-box"]).toBe(1);
    expect(out.unlockedLabels).toContain("レースメダル ×1");
    expect(out.record!.laps).toBeGreaterThan(100);
    expect(out.profile.history).toHaveLength(1);
    expect(out.profile.day.key).toBe("2026-11-30");
  });

  it("is idempotent per session id", () => {
    const first = confirmSession({ ...args, profile: newProfile(), log: log("a", [["start", 0], ["end", 20]]), now: T0 + 20 * MIN });
    const again = confirmSession({ ...args, profile: first.profile, log: log("a", [["start", 0], ["end", 20]]), now: T0 + 21 * MIN });
    expect(again.alreadyConfirmed).toBe(true);
    expect(again.profile).toBe(first.profile);
  });

  it("closes an unfinished log at `now`", () => {
    const out = confirmSession({ ...args, profile: newProfile(), log: log("b", [["start", 0]]), now: T0 + 10 * MIN });
    expect(out.record?.studyMs).toBe(10 * MIN);
  });

  it("resets daily progress on a new day but keeps lifetime totals", () => {
    const d1 = confirmSession({ ...args, profile: newProfile(), log: log("d1", [["start", 0], ["end", 20]]), now: T0 + 20 * MIN });
    const next = log("d2", [["start", 24 * 60], ["end", 24 * 60 + 20]]);
    const d2 = confirmSession({ ...args, profile: d1.profile, log: next, now: T0 + (24 * 60 + 20) * MIN });
    expect(d2.profile.day.key).toBe("2026-12-01");
    expect(d2.profile.day.studyMs).toBe(20 * MIN);
    expect(d2.profile.lifetimeStudyMs).toBe(40 * MIN);
    expect(d2.unlockedLabels).toContain("素材箱"); // daily-15 again on the new day
  });

  it("charges the battery while the app is closed", () => {
    const p = { ...newProfile(), battery: { soc: 0.2, wear: 0 }, batteryUpdatedAt: T0 };
    expect(batteryAt(MACHINE_001.battery, p, T0 + 60 * MIN).soc).toBeGreaterThan(0.7);
  });
});

describe("live simulator", () => {
  it("chunked feeding tracks the batch result closely", () => {
    const l = log("x", [["start", 0], ["pause", 10], ["resume", 12], ["end", 20]]);
    const now = T0 + 20 * MIN;
    const batch = simulate({ machine: MACHINE_001, course: TRAINING_CIRCUIT, intervals: buildIntervals(l, now), battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false } });
    const live = createSimulator({ machine: MACHINE_001, course: TRAINING_CIRCUIT, battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
    for (let t = T0; t <= now; t += 16_667) feedLive(live, buildIntervals({ ...l, events: l.events.filter((e) => e.at <= t) }, t));
    feedLive(live, buildIntervals(l, now));
    const st = live.state();
    expect(Math.abs(st.distanceM - batch.distanceM) / batch.distanceM).toBeLessThan(0.01);
    expect(st.lap).toBeGreaterThanOrEqual(batch.laps - 2);
  });
});

describe("course geometry", () => {
  it("the training circuit is a closed loop", () => {
    const g = courseGeometry(TRAINING_CIRCUIT);
    expect(g.closureError).toBeLessThan(1e-6);
    const end = g.poseAt(g.lapLength - 1e-9);
    expect(Math.hypot(end.x, end.y)).toBeLessThan(1e-3);
  });
});

describe("research during a session", () => {
  it("the session runs with the research it started with; team research counts from the next session", () => {
    const base = { ...newProfile(), research: [] as string[] };
    const l = { ...log("r", [["start", 0], ["end", 10]]), research: [] as string[] };
    const now = T0 + 10 * MIN;
    const args2 = { machine: MACHINE_001, course: TRAINING_CIRCUIT, tzOffsetMinutes: -540, log: l, now };
    const plain = confirmSession({ ...args2, profile: base });
    const bought = confirmSession({ ...args2, profile: { ...base, research: ["r-team-1"] } });
    expect(bought.record!.prizeCoins).toBe(plain.record!.prizeCoins);
    const next = confirmSession({ ...args2, log: { ...l, research: ["r-team-1"] }, profile: { ...base, research: ["r-team-1"] } });
    expect(next.record!.prizeCoins).toBeGreaterThan(plain.record!.prizeCoins!);
    expect(bought.profile.research).toEqual(["r-team-1"]);
  }, 20_000);
});
