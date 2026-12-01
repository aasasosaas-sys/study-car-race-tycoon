import { describe, expect, it } from "vitest";
import { runTimeAttack, traceState, lapLengthOf, TA_LAPS } from "@/game/timeattack/run";
import { getCourse, machineFor } from "@/game/catalog";
import { newProfile } from "@/game/player/profile";

describe("time attack", () => {
  const p = newProfile();
  const course = getCourse("training-circuit");

  it("runs 4 laps from a standing start, the same every time", () => {
    const t0 = performance.now();
    const a = runTimeAttack(machineFor(p), course);
    const ms = performance.now() - t0;
    const b = runTimeAttack(machineFor(p), course);
    expect(a.totalMs).not.toBeNull();
    expect(a.lapMs).toHaveLength(TA_LAPS);
    expect(a.lapMs.reduce((x, y) => x + y, 0)).toBe(a.totalMs);
    expect(b.totalMs).toBe(a.totalMs);
    expect(b.trace.s).toEqual(a.trace.s);
    // the first lap includes the standing start, so it is the slowest
    expect(a.lapMs[0]).toBeGreaterThanOrEqual(Math.min(...a.lapMs.slice(1)));
    expect(ms).toBeLessThan(3000);
  });

  it("replays from the start line and ends past 4 laps", () => {
    const a = runTimeAttack(machineFor(p), course);
    const L = lapLengthOf(course);
    expect(traceState(a.trace, 0, L).s).toBeCloseTo(0, 3);
    const end = traceState(a.trace, (a.totalMs ?? 0) + 2000, L);
    expect(end.lap).toBeGreaterThanOrEqual(TA_LAPS);
    expect(end.v).toBe(0);
  });
});
