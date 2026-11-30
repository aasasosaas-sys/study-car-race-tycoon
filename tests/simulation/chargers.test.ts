import { describe, expect, it } from "vitest";
import { simulate, type SimInput } from "@/game/simulation/run";
import { MACHINE_001, MOTOR_SPEED } from "@/game/machines/catalog";
import { TRAINING_CIRCUIT } from "@/game/circuits/catalog";
import { buyCharger, selectCharger, selectMachine, setRelayMachine } from "@/game/shop/actions";
import { migrateProfile, newProfile } from "@/game/player/profile";
import { pitSetup, relayMachineFor } from "@/game/catalog";

const MIN = 60_000;
const fast = { ...MACHINE_001, motor: MOTOR_SPEED };
const low = { soc: 0.02, wear: 0 };
const run = (over: Partial<SimInput>) =>
  simulate({ machine: fast, course: TRAINING_CIRCUIT, intervals: [{ kind: "study", start: 0, end: 60 * MIN }], battery: low, facilities: { charger: "charger-auto" }, recordSamples: false, ...over });

describe("pit chargers", () => {
  it("the rapid charger gets the machine back sooner but wears the pack", () => {
    const auto = run({});
    const rapid = run({ facilities: { charger: "charger-rapid" } });
    expect(rapid.distanceM).toBeGreaterThan(auto.distanceM);
    expect(rapid.battery.wear).toBeGreaterThan(auto.battery.wear);
  });

  it("a charged spare pack is swapped in within seconds instead of waiting for a charge", () => {
    const dual = run({ facilities: { charger: "charger-dual" }, spares: [{ soc: 1, wear: 0 }] });
    const auto = run({});
    expect(dual.packSwaps).toBe(1);
    expect(dual.distanceM).toBeGreaterThan(auto.distanceM);
    // the flat pack went onto the slow charger and is charging
    expect(dual.spares[0].soc).toBeGreaterThan(0.02);
  });

  it("the spare charges while the machine runs", () => {
    const r = run({ battery: { soc: 1, wear: 0 }, intervals: [{ kind: "study", start: 0, end: 20 * MIN }], facilities: { charger: "charger-dual" }, spares: [{ soc: 0.1, wear: 0 }] });
    expect(r.spares[0].soc).toBeCloseTo(0.1 + (1.6 * 20) / 60 / 1.9, 2);
  });

  it("the relay station sends the charged second machine out", () => {
    const r = run({ facilities: { charger: "station-twin" }, relay: { machine: MACHINE_001, battery: { soc: 1, wear: 0 } } });
    expect(r.carSwaps).toBeGreaterThanOrEqual(1);
    expect(r.relayBattery).not.toBeNull();
    // the main machine's pack charged while the relay machine ran
    expect(r.battery.soc).toBeGreaterThan(low.soc);
    const auto = run({});
    expect(r.distanceM).toBeGreaterThan(auto.distanceM);
  });

  it("buying, switching and the relay machine in the profile", () => {
    let p = { ...newProfile(), wallet: { coins: 100_000, researchTenths: 0, medals: 0 }, machinesOwned: ["machine-001", "machine-002"] };
    const b = buyCharger(p, "charger-dual");
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    p = b.profile;
    expect(p.facilities.charger).toBe("charger-dual");
    expect(p.pit.spares).toHaveLength(1);
    expect(buyCharger(p, "charger-dual").ok).toBe(false);
    const t = buyCharger(p, "station-twin");
    if (!t.ok) throw new Error(t.error);
    p = t.profile;
    expect(p.pit.relayMachineId).toBe("machine-002");
    expect(relayMachineFor(p)).not.toBeNull();
    expect(pitSetup(p, fast, Date.now()).relay).toBeDefined();
    expect(setRelayMachine(p, "machine-001").ok).toBe(false);
    // choosing the relay machine as the main one swaps the roles
    const s = selectMachine(p, "machine-002");
    expect(s.ok && s.profile.pit.relayMachineId).toBe("machine-001");
    const back = selectCharger(p, "charger-basic");
    expect(back.ok && back.profile.facilities.charger).toBe("charger-basic");
  });

  it("old saves with the auto pit charger keep it", () => {
    const p = migrateProfile({ ...newProfile(), facilities: { autoPitCharger: true }, pit: undefined } as never);
    expect(p.facilities.charger).toBe("charger-auto");
    expect(p.pit.owned).toContain("charger-auto");
  });
});
