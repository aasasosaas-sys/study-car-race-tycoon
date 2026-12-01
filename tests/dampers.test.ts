import { describe, expect, it } from "vitest";
import { buildMachine } from "../game/parts/build";
import { MACHINE_001 } from "../game/machines/catalog";
import { COURSES } from "../game/circuits/catalog";
import { STARTER_PARTS } from "../game/parts/catalog";
import { buildProfile } from "../game/simulation/profile";
import { bodyParams, dampersSettled, restBody, stepBody } from "../game/simulation/body";
import { createSimulator } from "../game/simulation/run";
import { damperVoice } from "../audio/damperClank";

const prof = buildProfile(COURSES[0]);
const env = { driveForce: 0, kappa: 0, bank: 0, scrub: 0, cornerFactor: 1, rough: 0 };

function dropped(damper: string, pitch: number) {
  const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, damper, plate: "plate-frp" });
  const bp = bodyParams(m);
  const b = restBody(prof, bp, 0.3, 0);
  b.Z += 0.03;
  b.th = pitch;
  b.frontOn = b.rearOn = false;
  let hits = 0;
  let maxLift = 0;
  let landed = false;
  for (let i = 0; i < 800; i++) {
    stepBody(prof, bp, b, 0.001, env);
    hits += b.dHits;
    b.dHits = 0;
    if (b.frontOn || b.rearOn) landed = true;
    if (landed) maxLift = Math.max(maxLift, b.lift);
  }
  return { hits, maxLift, settled: dampersSettled(b, bp), bp };
}

describe("mass dampers", () => {
  it("parts become moving weights (front + rear), slide dampers and balance weights do not", () => {
    const set = buildMachine(MACHINE_001, { ...STARTER_PARTS, damper: "damper-set" });
    expect(set.massDampers?.length).toBe(2);
    expect(set.massDampers![0].x).toBeGreaterThan(0);
    expect(set.massDampers![1].x).toBeLessThan(0);
    expect(buildMachine(MACHINE_001, { ...STARTER_PARTS, damper: "damper-slide-front", plate: "plate-frp" }).massDampers ?? []).toHaveLength(0);
    expect(buildMachine(MACHINE_001, { ...STARTER_PARTS, damper: "damper-balance-weight" }).massDampers ?? []).toHaveLength(0);
  });

  it("a nose-down landing makes the weights hit their stops, then they settle", () => {
    const r = dropped("damper-heavy", 0.15);
    expect(r.hits).toBeGreaterThan(0);
    expect(r.settled).toBe(true);
    // the chassis carries less mass than the whole machine (the weights are separate bodies)
    expect(r.bp.mBody).toBeLessThan(r.bp.m);
  });

  it("a heavy damper bounces less than none after a nose-down landing", () => {
    expect(dropped("damper-heavy", 0.15).maxLift).toBeLessThan(dropped("damper-none", 0.15).maxLift);
  });

  it("the live state reports hits on a wavy course and none without dampers", () => {
    const wave = COURSES.find((c) => c.id === "wave-oval")!;
    const run = (damper: string) => {
      const sim = createSimulator({ machine: buildMachine(MACHINE_001, { ...STARTER_PARTS, damper, plate: "plate-frp" }), course: wave, battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
      sim.advance("study", 0, 30_000);
      return sim.state();
    };
    expect(run("damper-set").damperHits).toBeGreaterThan(0);
    expect(run("damper-none").damperHits).toBe(0);
  });

  it("clack voices: heavier rings lower; none for slide dampers", () => {
    expect(damperVoice("damper-heavy")!.pitch).toBeLessThan(damperVoice("damper-light")!.pitch);
    expect(damperVoice("damper-slide-front")).toBeNull();
    expect(damperVoice("damper-none")).toBeNull();
  });
});
