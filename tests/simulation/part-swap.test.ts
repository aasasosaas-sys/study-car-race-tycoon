import { describe, expect, it } from "vitest";
import { createSimulator, feedLive, simulate } from "@/game/simulation/run";
import { buildMachine } from "@/game/parts/build";
import { MACHINE_001 } from "@/game/machines/catalog";
import { TRAINING_CIRCUIT } from "@/game/circuits/catalog";
import { STARTER_PARTS } from "@/game/parts/catalog";
import { confirmSession } from "@/game/session/confirm";
import { newProfile } from "@/game/player/profile";
import { sessionMachines } from "@/game/catalog";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 2, 1, 0);
const slow = buildMachine(MACHINE_001, { ...STARTER_PARTS }, []);
const fast = buildMachine(MACHINE_001, { ...STARTER_PARTS, motor: "motor-hyper" }, []);
const base = { course: TRAINING_CIRCUIT, battery: { soc: 1, wear: 0 }, facilities: { charger: "charger-basic" }, recordSamples: false } as const;
const intervals = [{ kind: "study" as const, start: T0, end: T0 + 20 * MIN }];

describe("swapping parts during a session", () => {
  it("the machine changes from the swap time on", () => {
    const none = simulate({ ...base, machine: slow, intervals });
    const swapped = simulate({ ...base, machine: slow, intervals, changes: [{ at: T0 + 10 * MIN, machine: fast }] });
    expect(swapped.laps).toBeGreaterThan(none.laps);
    expect(swapped.maxSpeed).toBeGreaterThan(none.maxSpeed);
  });

  it("the live race (fed in pieces, swap added later) matches the confirmed result", () => {
    const changes = [{ at: T0 + 10 * MIN, machine: fast }];
    const whole = simulate({ ...base, machine: slow, intervals, changes });
    const live = createSimulator({ ...base, machine: slow });
    for (let t = 1; t <= 20; t++) {
      if (t === 11) live.setChanges(changes); // the swap is made at 10 min; the live view hears of it a moment later
      feedLive(live, [{ kind: "study", start: T0, end: T0 + t * MIN }]);
    }
    const r = live.result();
    expect(r.laps).toBe(whole.laps);
    expect(r.distanceM).toBeCloseTo(whole.distanceM, 6);
  });

  it("the session log keeps the start parts and each swap", () => {
    const p = newProfile();
    const log = { id: "s", mode: "free" as const, events: [{ type: "start" as const, at: T0 }, { type: "end" as const, at: T0 + 20 * MIN }], equipped: { ...STARTER_PARTS }, partChanges: [{ at: T0 + 10 * MIN, equipped: { ...STARTER_PARTS, motor: "motor-hyper" } }] };
    const owned = { ...p, parts: { ...p.parts, owned: { ...p.parts.owned, "motor-hyper": 1 }, equipped: { ...STARTER_PARTS, motor: "motor-hyper" } } };
    const { machine, changes } = sessionMachines(owned, log);
    expect(machine.motor).toEqual(slow.motor);
    expect(changes[0].machine.motor).toEqual(fast.motor);
    const out = confirmSession({ profile: owned, log, now: T0 + 20 * MIN, machine, changes, course: TRAINING_CIRCUIT });
    expect(out.record!.laps).toBe(simulate({ ...base, machine, intervals, changes }).laps);
  });
});
