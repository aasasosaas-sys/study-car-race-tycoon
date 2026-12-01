import { describe, expect, it } from "vitest";
import { addTimeAttack } from "@/game/timeattack/records";
import { newProfile } from "@/game/player/profile";
import type { TaResult } from "@/game/timeattack/run";

const run = (totalMs: number | null, lapMs: number[], simVersion = 7): TaResult => ({ simVersion, courseId: "c", totalMs, lapMs, courseOuts: 0, maxSpeed: 4, trace: { dt: 50, s: [], lap: [], m: [], v: [], lift: [], pr: [], r: [], co: [], lo: [], air: [] } });

describe("time attack records", () => {
  it("keeps the best run, the fastest lap, counts and history", () => {
    let p = newProfile();
    let r = addTimeAttack(p, "c", run(18000, [5000, 4300, 4300, 4400]), "m1", 1);
    expect(r.newBest).toBe(true);
    p = r.profile;
    r = addTimeAttack(p, "c", run(19000, [5000, 4200, 4900, 4900]), "m2", 2);
    expect(r.newBest).toBe(false);
    p = r.profile;
    r = addTimeAttack(p, "c", run(null, [5100]), "m3", 3);
    p = r.profile;
    const rec = p.timeAttack!.c;
    expect(rec.best?.totalMs).toBe(18000);
    expect(rec.best?.machineId).toBe("m1");
    expect(rec.bestLap).toEqual({ ms: 4200, machineId: "m2", at: 2 });
    expect(rec.attempts).toBe(3);
    expect(rec.finishes).toBe(2);
    expect(rec.history.map((h) => h.totalMs)).toEqual([null, 19000, 18000]);
    expect(rec.history[2].best).toBe(true);
  });

  it("a run under new simulation rules starts a fresh best", () => {
    let p = addTimeAttack(newProfile(), "c", run(15000, [4000]), "m1", 1).profile;
    const r = addTimeAttack(p, "c", run(16000, [4100], 8), "m1", 2);
    p = r.profile;
    expect(r.newBest).toBe(true);
    expect(p.timeAttack!.c.best?.totalMs).toBe(16000);
  });
});
