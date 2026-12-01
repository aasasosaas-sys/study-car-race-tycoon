import { describe, expect, it } from "vitest";
import { buildMachine } from "../game/parts/build";
import { MACHINE_001 } from "../game/machines/catalog";
import { COURSES } from "../game/circuits/catalog";
import { STARTER_PARTS } from "../game/parts/catalog";
import { simulate, cornerSpeedLimit } from "../game/simulation/run";
import { bodyParams } from "../game/simulation/body";

const build = (o: Record<string, string>) => buildMachine(MACHINE_001, { ...STARTER_PARTS, ...o });
const run = (o: Record<string, string>, course = "training-circuit", ms = 120_000) =>
  simulate({ machine: build(o), course: COURSES.find((c) => c.id === course)!, intervals: [{ kind: "study", start: 0, end: ms }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });

describe("what tyres, rollers and plates physically do", () => {
  it("tyre compounds: sponge grips and is soft and damped, hard / low-friction are stiff with little grip", () => {
    const sponge = build({ tire: "tire-sponge" });
    const hard = build({ tire: "tire-hard" });
    const lf = build({ tire: "tire-lf-low26" });
    expect(sponge.tyreGrip!).toBeGreaterThan(hard.tyreGrip!);
    expect(lf.tyreGrip!).toBeLessThan(hard.tyreGrip!);
    expect(sponge.tyreHz!).toBeLessThan(hard.tyreHz!);
    expect(sponge.tyreZeta!).toBeGreaterThan(hard.tyreZeta!);
  });

  it("grippy tyres scrub in corners: a low-friction tyre laps a corner-heavy course faster than a sponge of the same size", () => {
    expect(run({ tire: "tire-lf-low26" }).bestLapS!).toBeLessThan(run({ tire: "tire-reston-blue" }).bestLapS!);
  });

  it("rubber-ring rollers drag on the wall (slower) and damp the roll", () => {
    const rubber = build({ roller: "roller-double-alu-rubber" });
    const alu = build({ roller: "roller-double-alu-1312" });
    expect(rubber.rollerFriction).toBeGreaterThan(alu.rollerFriction);
    expect(bodyParams(rubber).rollZeta).toBeGreaterThan(bodyParams(alu).rollZeta);
  });

  it("two-stage rollers and stabilisers let the machine lean further before it climbs the wall", () => {
    expect(bodyParams(build({ roller: "roller-double-alu-1312" })).rollCrit).toBeGreaterThan(bodyParams(build({ roller: "roller-13-alu-ringless" })).rollCrit);
    expect(bodyParams(build({ plate: "plate-tube-stabi" })).rollCrit).toBeGreaterThan(bodyParams(build({ plate: "plate-frp" })).rollCrit);
  });

  it("stiff carbon stays keep the roller span under load: a higher corner limit than bending stock stays", () => {
    const carbon = build({ plate: "plate-hg-carbon-wide-front-2" });
    const frp = { ...carbon, stayFlex: build({ plate: "plate-frp-wide-front-vz" }).stayFlex };
    expect(cornerSpeedLimit(carbon, 0.3)).toBeGreaterThan(cornerSpeedLimit(frp, 0.3));
  });

  it("an angle plate adds down-thrust; a motor support improves the drivetrain", () => {
    expect(build({ plate: "plate-roller-angle" }).rollerThrust!).toBeGreaterThan(0);
    expect(build({ plate: "plate-alu-motor-support" }).drivetrainEfficiency).toBeGreaterThan(build({ plate: "plate-frp" }).drivetrainEfficiency);
  });
});
