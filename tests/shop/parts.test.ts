import { describe, expect, it } from "vitest";
import { buildMachine, benchMachine } from "@/game/parts/build";
import { MACHINE_001 } from "@/game/machines/catalog";
import { CROSS_EIGHT, TRAINING_CIRCUIT } from "@/game/circuits/catalog";
import { STARTER_PARTS } from "@/game/parts/catalog";
import { migrateProfile, newProfile } from "@/game/player/profile";
import { buyFacility, buyPart, equipPart, openInventoryBox } from "@/game/shop/actions";
import { openBox, rng } from "@/game/economy/boxes";

describe("buildMachine", () => {
  it("applies equipped parts", () => {
    const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, motor: "motor-speed", gear: "gear-3.5", roller: "roller-wide", tire: "tire-low" });
    expect(m.motor.id).toBe("motor-speed");
    expect(m.gearRatio).toBe(3.5);
    expect(m.rollerSpan).toBeCloseTo(0.104);
    expect(m.tireRadius).toBe(0.012);
    expect(m.cgHeight).toBeLessThan(MACHINE_001.cgHeight); // smaller tires lower the CG
  });

  it("upgrades change the bench results in the expected direction", () => {
    const starter = benchMachine(buildMachine(MACHINE_001, STARTER_PARTS), TRAINING_CIRCUIT);
    const speed = benchMachine(buildMachine(MACHINE_001, { ...STARTER_PARTS, motor: "motor-speed" }), TRAINING_CIRCUIT);
    const bigBattery = benchMachine(buildMachine(MACHINE_001, { ...STARTER_PARTS, battery: "battery-nimh-2500" }), TRAINING_CIRCUIT);
    expect(speed.topSpeed).toBeGreaterThan(starter.topSpeed);
    expect(speed.batteryMinutes).toBeLessThan(starter.batteryMinutes);
    expect(bigBattery.batteryMinutes).toBeGreaterThan(starter.batteryMinutes);
  });

  it("a fast low-tyre hyper build flies off the lane-change bridge crest into the cross-eight corner", () => {
    const hyper = benchMachine(buildMachine(MACHINE_001, { ...STARTER_PARTS, motor: "motor-hyper", tire: "tire-low", plate: "plate-frp", roller: "roller-wide", bearing: "bearing-620", brake: "brake-mid", damper: "damper-heavy" }), CROSS_EIGHT);
    expect(hyper.courseOuts).toBeGreaterThan(0);
    expect(hyper.cornerRisk).toBeGreaterThan(1);
  });
});

describe("shop actions", () => {
  it("buys, equips and rejects invalid purchases", () => {
    let p = newProfile();
    const r1 = buyPart(p, "motor-speed");
    expect(r1.ok).toBe(true);
    if (!r1.ok) return;
    p = r1.profile;
    expect(p.wallet.coins).toBe(4500 - 1800 * 1.5);
    expect(buyPart(p, "motor-speed")).toEqual({ ok: false, error: "すでに持っています" });
    expect(buyPart(p, "motor-hyper")).toEqual({ ok: false, error: "コインが足りません" });
    const r2 = equipPart(p, "motor-speed");
    expect(r2.ok && r2.profile.parts.equipped.motor).toBe("motor-speed");
    expect(equipPart(p, "gear-3.5").ok).toBe(false);
  });

  it("buys the auto pit charger once", () => {
    const r = buyFacility(newProfile(), "auto-pit-charger");
    expect(r.ok && r.profile.facilities.charger).toBe("charger-auto");
    if (r.ok) expect(buyFacility(r.profile, "auto-pit-charger").ok).toBe(false);
  });

  it("opens boxes deterministically and consumes them", () => {
    const p = { ...newProfile(), inventory: { "parts-box": 2 }, rngCounter: 12345 };
    const a = openInventoryBox(p, "parts-box");
    const b = openInventoryBox(p, "parts-box");
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.reward).toEqual(b.reward); // same seed, same reward
    expect(a.profile.inventory["parts-box"]).toBe(1);
    expect(a.profile.rngCounter).toBe(12346);
    expect(openInventoryBox({ ...p, inventory: {} }, "parts-box").ok).toBe(false);
  });

  it("box contents are valid across many seeds", () => {
    for (let s = 0; s < 500; s++) {
      const r = openBox("special-parts-box", s, {});
      expect(["part", "duplicate"]).toContain(r.kind);
      const m = openBox("material-box", s, {});
      expect(["coins", "research"]).toContain(m.kind);
    }
    const r = rng(1);
    expect(r()).toBeGreaterThanOrEqual(0);
  });
});

describe("profile migration", () => {
  it("keeps progress and adds parts to old saves", () => {
    const old = { wallet: { coins: 5000, researchTenths: 3, medals: 2 }, lifetimeStudyMs: 123 } as never;
    const p = migrateProfile(old);
    expect(p.wallet.coins).toBe(5000);
    expect(p.lifetimeStudyMs).toBe(123);
    expect(p.parts.equipped.motor).toBe("motor-standard");
    expect(p.parts.owned["roller-plastic"]).toBe(1);
  });
});
