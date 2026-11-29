import { describe, expect, it } from "vitest";
import { cornerSpeedLimit, simulate, type SimInput } from "@/game/simulation/run";
import { MACHINE_001, MOTOR_SPEED } from "@/game/machines/catalog";
import { TRAINING_CIRCUIT } from "@/game/circuits/catalog";
import type { MachineSpec } from "@/game/machines/types";

const MIN = 60_000;
const base = (over: Partial<SimInput> = {}): SimInput => ({
  machine: MACHINE_001,
  course: TRAINING_CIRCUIT,
  intervals: [{ kind: "study", start: 0, end: 10 * MIN }],
  battery: { soc: 1, wear: 0 },
  facilities: { autoPitCharger: false },
  ...over,
});

describe("simulate", () => {
  it("is deterministic", () => {
    const a = simulate(base());
    const b = simulate(base());
    expect(a.distanceM).toBe(b.distanceM);
    expect(a.battery).toEqual(b.battery);
    expect(a.samples.length).toBe(b.samples.length);
  });

  it("reaches a plausible toy-scale top speed and laps", () => {
    const r = simulate(base());
    expect(r.maxSpeed).toBeGreaterThan(2.5);
    expect(r.maxSpeed).toBeLessThan(8);
    expect(r.laps).toBeGreaterThan(50);
    expect(r.bestLapS).not.toBeNull();
    expect(r.samples.length).toBe(601); // 1 Hz telemetry incl. t=0
  });

  it("only drives during study; breaks charge the battery", () => {
    const r = simulate(
      base({
        intervals: [
          { kind: "study", start: 0, end: 20 * MIN },
          { kind: "break", start: 20 * MIN, end: 25 * MIN },
        ],
      }),
    );
    const studyEnd = r.samples[20 * 60];
    const breakEnd = r.samples[25 * 60];
    expect(breakEnd.mode).toBe("break-charge");
    expect(breakEnd.v).toBe(0);
    expect(breakEnd.soc).toBeGreaterThan(studyEnd.soc);
    expect(r.runTimeS).toBeCloseTo(20 * 60, 0);
  });

  it("stops when flat without a pit charger, and pit-charges with one", () => {
    const low = { soc: 0.02, wear: 0 };
    const fast = { ...MACHINE_001, motor: MOTOR_SPEED };
    const stuck = simulate(base({ battery: low, machine: fast }));
    expect(stuck.samples.some((s) => s.mode === "stopped-empty")).toBe(true);
    const long = [{ kind: "study" as const, start: 0, end: 60 * MIN }];
    const pit = simulate(base({ battery: low, machine: fast, intervals: long, facilities: { autoPitCharger: true } }));
    expect(pit.pitStops).toBeGreaterThan(0);
    expect(pit.samples.some((s) => s.mode === "pit-charge")).toBe(true);
    const stuckLong = simulate(base({ battery: low, machine: fast, intervals: long }));
    expect(pit.distanceM).toBeGreaterThan(stuckLong.distanceM * 2);
  });

  it("drains more current with the faster motor", () => {
    const std = simulate(base());
    const fast = simulate(base({ machine: { ...MACHINE_001, motor: MOTOR_SPEED } }));
    expect(fast.battery.soc).toBeLessThan(std.battery.soc);
    expect(fast.maxSpeed).toBeGreaterThan(std.maxSpeed);
  });

  it("battery wear is not repaired by charging", () => {
    const r = simulate(
      base({
        intervals: [
          { kind: "study", start: 0, end: 30 * MIN },
          { kind: "break", start: 30 * MIN, end: 90 * MIN },
        ],
      }),
    );
    expect(r.battery.wear).toBeGreaterThan(0);
    expect(r.battery.soc).toBeCloseTo(1, 2);
  });
});

describe("cornering", () => {
  it("lower centre of gravity raises the corner speed limit", () => {
    const low: MachineSpec = { ...MACHINE_001, cgHeight: 0.014 };
    expect(cornerSpeedLimit(low, 0.4)).toBeGreaterThan(cornerSpeedLimit(MACHINE_001, 0.4));
    expect(cornerSpeedLimit(MACHINE_001, Infinity)).toBe(Infinity);
  });

  it("a machine that is too fast for the corners flies off", () => {
    const rocket: MachineSpec = { ...MACHINE_001, gearRatio: 2.6, cgHeight: 0.03, motor: { ...MOTOR_SPEED, noLoadRpm: 30000, resistance: 0.6 } };
    const r = simulate(base({ machine: rocket }));
    expect(r.courseOuts).toBeGreaterThan(0);
    expect(r.samples.some((s) => s.mode === "course-out")).toBe(true);
    // partial laps after a course-out are never timed: a lap can't beat the physical minimum
    if (r.bestLapS !== null) expect(r.bestLapS).toBeGreaterThan(r.lapLength / r.maxSpeed);
  });
});
