import { describe, expect, it } from "vitest";
import { buildMachine } from "@/game/parts/build";
import { MACHINE_001 } from "@/game/machines/catalog";
import { STARTER_PARTS } from "@/game/parts/catalog";

describe("body off", () => {
  it("is lighter, lower and has less (not zero) drag", () => {
    const withBody = buildMachine(MACHINE_001, STARTER_PARTS);
    const bare = buildMachine(MACHINE_001, { ...STARTER_PARTS, body: "body-none" });
    expect(bare.baseMassKg).toBeLessThan(withBody.baseMassKg);
    expect(bare.cgHeight).toBeLessThan(withBody.cgHeight);
    expect(bare.dragArea).toBeLessThan(withBody.dragArea);
    expect(bare.dragArea).toBeGreaterThan(withBody.dragArea * 0.5);
  });

  it("gold terminals lower the circuit resistance; the cooling shield cools the motor", () => {
    const base = buildMachine(MACHINE_001, STARTER_PARTS);
    expect(buildMachine(MACHINE_001, { ...STARTER_PARTS, electric: "electric-gold-super2" }).battery.cellResistance).toBeLessThan(base.battery.cellResistance);
    expect(buildMachine(MACHINE_001, { ...STARTER_PARTS, electric: "electric-cooling-shield" }).motor.cooling).toBeGreaterThan(base.motor.cooling);
  });
});
