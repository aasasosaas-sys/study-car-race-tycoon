import { describe, expect, it } from "vitest";
import { equipPart, selectMachine } from "../../game/shop/actions";
import { fitEquipment, partFitsMachineId } from "../../game/parts/compat";
import { LINEUP } from "../../game/machines/lineup";
import { PARTS, STARTER_BY_CHASSIS } from "../../game/parts/catalog";
import { migrateProfile, newProfile, type Profile } from "../../game/player/profile";
import { buildMachine, MAX_ROLLER_SPAN } from "../../game/parts/build";
import { machineSpecFor } from "../../game/machines/lineup";

const single = LINEUP.find((m) => m.chassis === "single")!;
const double = LINEUP.find((m) => m.chassis === "double")!;
const narrow = LINEUP.find((m) => m.maxTireMm === 26)!;

const withParts = (p: Profile, ids: string[], machineId = p.machineId): Profile => ({
  ...p,
  machineId,
  machinesOwned: Array.from(new Set([...p.machinesOwned, machineId])),
  parts: { ...p.parts, owned: { ...p.parts.owned, ...Object.fromEntries(ids.map((i) => [i, 1])) } },
});

describe("part compatibility", () => {
  it("motors and gear sets only fit their chassis layout", () => {
    expect(partFitsMachineId("motor-hyper-pro", single.id, {}).ok).toBe(false);
    expect(partFitsMachineId("motor-hyper", double.id, {}).ok).toBe(false);
    expect(partFitsMachineId("gear-3.5", double.id, {}).ok).toBe(false);
    expect(partFitsMachineId("gear-3.5-pro", double.id, {}).ok).toBe(true);
  });

  it("tyres must clear the body", () => {
    const r = partFitsMachineId("tire-xl", narrow.id, {});
    expect(r.ok).toBe(false);
    expect(!r.ok && r.reason).toContain("31mm");
  });

  it("wide rollers and heavy dampers need a plate", () => {
    expect(partFitsMachineId("roller-wide", single.id, { plate: "plate-none" }).ok).toBe(false);
    expect(partFitsMachineId("roller-wide", single.id, { plate: "plate-frp" }).ok).toBe(true);
  });

  it("equipping refuses parts that do not fit and removing the plate drops dependent parts", () => {
    let p = withParts(newProfile(), ["motor-hyper-pro", "plate-frp", "roller-wide"], single.id);
    expect(equipPart(p, "motor-hyper-pro").ok).toBe(false);
    const a = equipPart(p, "plate-frp");
    expect(a.ok).toBe(true);
    p = a.ok ? a.profile : p;
    const b = equipPart(p, "roller-wide");
    expect(b.ok && b.profile.parts.equipped.roller).toBe("roller-wide");
    p = b.ok ? b.profile : p;
    const c = equipPart(p, "plate-none");
    expect(c.ok && c.profile.parts.equipped.roller).not.toBe("roller-wide");
  });

  it("switching machines swaps parts that do not fit (same family when owned)", () => {
    let p = withParts(newProfile(), ["motor-hyper", "motor-hyper-pro"], single.id);
    const e = equipPart(p, "motor-hyper");
    p = e.ok ? e.profile : p;
    p = { ...p, machinesOwned: [...p.machinesOwned, double.id] };
    const r = selectMachine(p, double.id);
    expect(r.ok && r.profile.parts.equipped.motor).toBe("motor-hyper-pro");
    expect(r.ok && r.profile.parts.equipped.gear).toBe(STARTER_BY_CHASSIS.double.gear);
  });

  it("fitEquipment always yields a valid set for every machine", () => {
    const all = Object.fromEntries(PARTS.map((x) => [x.id, 1]));
    for (const m of LINEUP) {
      const { equipped } = fitEquipment({ motor: "motor-sprint", gear: "gear-3.5", tire: "tire-xl", roller: "roller-wide", plate: "plate-none" }, m.id, all);
      for (const id of Object.values(equipped)) expect(partFitsMachineId(id, m.id, equipped).ok, `${m.id} ${id}`).toBe(true);
    }
  });

  it("roller width never exceeds the 105 mm rule", () => {
    const m = buildMachine(machineSpecFor(single.id), { roller: "roller-low-friction", plate: "plate-frp-wide" });
    expect(m.rollerSpan).toBeLessThanOrEqual(MAX_ROLLER_SPAN);
  });

  it("old saves get the new part categories and both starter sets", () => {
    const old = { ...newProfile(), version: 3, parts: { owned: { "motor-standard": 1, "gear-4.0": 1 }, equipped: { motor: "motor-standard", gear: "gear-4.0" } } } as unknown as Profile;
    const p = migrateProfile(old);
    expect(p.parts.equipped.brake).toBe("brake-none");
    expect(p.parts.owned["motor-standard-pro"]).toBe(1);
  });
});
