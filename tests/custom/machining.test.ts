import { describe, expect, it } from "vitest";
import { addOp, SHELL, workEffect, type MachineWork } from "../../game/custom/machining";
import { undoWork, workOnMachine } from "../../game/custom/actions";
import { setCustomContent } from "../../game/custom/registry";
import { newProfile } from "../../game/player/profile";
import { machineSpecFor } from "../../game/machines/lineup";

const hole = (y: number, r = 0.004) => ({ t: "drill" as const, p: [0.02, y, 0.01] as [number, number, number], n: [0, 1, 0] as [number, number, number], r });

describe("hands-on machining", () => {
  it("drilling removes π r² t ρ of shell and lowers the CG when done high up", () => {
    const fx = workEffect({ ops: [hole(0.03)] }, 0.13, 0.0175);
    expect(fx.massRemovedKg).toBeCloseTo(Math.PI * 0.004 ** 2 * SHELL.thickness * SHELL.density, 9);
    expect(fx.cgDelta).toBeLessThan(0);
    expect(fx.strength).toBeLessThan(1);
  });

  it("sanding never goes through the shell at one spot", () => {
    const sand = (d: number) => ({ t: "sand" as const, p: [0, 0.03, 0] as [number, number, number], n: [0, 1, 0] as [number, number, number], r: 0.005, d });
    const w: MachineWork = { ops: Array.from({ length: 50 }, () => sand(0.0003)) };
    const fx = workEffect(w, 0.13, 0.0175);
    expect(fx.massRemovedKg).toBeLessThanOrEqual(Math.PI * 0.005 ** 2 * SHELL.thickness * 0.75 * SHELL.density + 1e-12);
  });

  it("many big holes weaken the shell", () => {
    const w: MachineWork = { ops: Array.from({ length: 40 }, (_, i) => hole(0.02 + i * 0.0001, 0.005)) };
    expect(workEffect(w, 0.13, 0.0175).strength).toBeLessThan(0.75);
  });

  it("rejects bad operations and caps the number of holes", () => {
    expect(addOp(undefined, { ...hole(0.02), r: 0.05 }).ok).toBe(false);
    let w: MachineWork = { ops: [] };
    for (let i = 0; i < SHELL.maxHoles; i++) w = (addOp(w, hole(0.02)) as { work: MachineWork }).work;
    expect(addOp(w, hole(0.02)).ok).toBe(false);
  });

  it("work changes the machine's mass and can be undone", () => {
    let p = newProfile();
    const before = machineSpecFor("machine-001").baseMassKg;
    for (let i = 0; i < 10; i++) {
      const r = workOnMachine(p, "machine-001", hole(0.03, 0.005));
      if (r.ok) p = r.profile;
    }
    setCustomContent(p);
    expect(machineSpecFor("machine-001").baseMassKg).toBeLessThan(before);
    const u = undoWork(p, "machine-001", Infinity);
    if (u.ok) setCustomContent(u.profile);
    expect(machineSpecFor("machine-001").baseMassKg).toBeCloseTo(before, 9);
  });
});