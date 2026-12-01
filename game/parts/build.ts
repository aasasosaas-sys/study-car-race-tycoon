/** Assemble a MachineSpec from a base machine + equipped parts, and quick performance bench. */
import type { Course } from "../circuits/course";
import type { MachineSpec } from "../machines/types";
import { createSimulator, simulate } from "../simulation/run";
import { getPart, STARTER_PARTS, type PartCategory } from "./catalog";
import { applyResearch } from "../research/tree";
import { damperKind, massDampersOf } from "./dampers";
import { plateTraits, rollerTraits, tyreTraits } from "./traits";

export type Equipped = Record<PartCategory, string>;

/** Regulation: the machine (rollers included) may be at most 105 mm wide. */
export const MAX_ROLLER_SPAN = 0.105;

/**
 * Base values are those of the starter parts; parts replace or adjust them. The base machine's
 * drivetrain efficiency carries the chassis layout bonus (double shaft) on top of the 0.7 of the
 * starter gear, so gears and bearings add to it. Callers pass an equipment set that fits the machine
 * (see `fitEquipment`).
 */
/** `research`: the player's completed research, applied on top of the parts (see game/research/tree.ts). */
export function buildMachine(base: MachineSpec, equipped: Partial<Equipped>, research?: readonly string[]): MachineSpec {
  const eq = { ...STARTER_PARTS, ...equipped };
  const m: MachineSpec = { ...base, brake: 0, damper: 0, massDampers: undefined, slideDamper: undefined };
  const chassisBonus = base.drivetrainEfficiency - 0.7;
  let extraMass = 0;
  let cgDelta = 0;
  let span = base.rollerSpan;
  let spanBonus = 0;
  let gearEff = 0.7;
  let bearingEff = 0;
  let rollCatch = 0;
  let plateEff = 0;
  let bodyStrength = base.bodyStrength ?? 1;
  let resistanceDelta = 0;
  let coolingBonus = 0;
  for (const id of Object.values(eq)) {
    const p = getPart(id);
    if (!p) continue;
    switch (p.category) {
      case "motor":
        m.motor = p.motor;
        break;
      case "battery":
        m.battery = p.battery;
        break;
      case "gear":
        m.gearRatio = p.gearRatio;
        gearEff = p.efficiency;
        break;
      case "tire": {
        const radius = p.diameterMm / 2000;
        // CG moves with the axle height
        cgDelta += (radius - base.tireRadius) * 0.9;
        m.tireRadius = radius;
        m.rollingResistance = p.rollingResistance;
        extraMass += p.massKg;
        // the compound: grip, stiffness and damping are modelled directly (no separate "bounce" number)
        const t = tyreTraits(p);
        m.tyreGrip = t.mu;
        m.tyreHz = t.hz;
        m.tyreZeta = t.zeta;
        break;
      }
      case "roller": {
        span = p.span;
        const t = rollerTraits(p);
        // rubber rings grip the wall: more drag in corners (and less bouncing off the wall)
        m.rollerFriction = t.rollDamping >= 0.2 ? Math.max(p.friction * 1.9, 0.07) : p.friction;
        m.rollerHeight = t.height;
        rollCatch += t.catchRoll;
        m.rollDamping = t.rollDamping;
        extraMass += p.massKg;
        break;
      }
      case "brake":
        m.brake = p.brake;
        extraMass += p.massKg;
        break;
      case "damper":
        // mass dampers work by actually moving (simulated weights), slide dampers damp the roll
        if (damperKind(p.id) === "slide") m.slideDamper = p.damper;
        else {
          m.massDampers = massDampersOf(p);
          m.damper = p.damper;
        }
        extraMass += p.massKg;
        cgDelta += p.cgDelta;
        break;
      case "bearing":
        m.bearingLoss = base.bearingLoss * p.lossFactor;
        bearingEff = p.efficiencyBonus;
        extraMass += p.massKg;
        break;
      case "plate": {
        spanBonus = p.spanBonus;
        extraMass += p.massKg;
        const t = plateTraits(p);
        plateEff = t.efficiency;
        rollCatch += t.catchRoll;
        m.rollerThrust = t.thrust;
        m.stayFlex = t.flex;
        break;
      }
      case "body":
        // a thin polycarbonate shell is lighter (and sits the mass a little lower)
        extraMass += p.massKg;
        cgDelta += p.cgDelta;
        bodyStrength *= p.strength;
        if (p.dragFactor) m.dragArea = base.dragArea * p.dragFactor;
        break;
      case "electric":
        resistanceDelta += p.resistanceDelta;
        coolingBonus += p.coolingBonus;
        extraMass += p.massKg;
        break;
    }
  }
  // terminals lower the circuit resistance (spread over the two cells); cooling helps the motor shed heat
  if (resistanceDelta) m.battery = { ...m.battery, cellResistance: Math.max(0.005, m.battery.cellResistance + resistanceDelta / 2) };
  if (coolingBonus) m.motor = { ...m.motor, cooling: m.motor.cooling + coolingBonus };
  m.drivetrainEfficiency = Math.min(0.92, gearEff + chassisBonus + bearingEff + plateEff);
  m.rollCatch = rollCatch;
  if (m.stayFlex === undefined) m.stayFlex = plateTraits(undefined).flex;
  m.rollerSpan = Math.min(MAX_ROLLER_SPAN, span + spanBonus);
  m.damper = Math.max(0, Math.min(1, m.damper ?? 0));
  m.bodyStrength = bodyStrength;
  m.baseMassKg = base.baseMassKg + extraMass;
  m.cgHeight = base.cgHeight + cgDelta;
  return applyResearch(m, research);
}

export interface BenchResult {
  /** highest speed on the course of the test run [m/s] (sound previews) */
  topSpeed: number;
  /** top speed on a long flat straight [m/s]: the same for every course (what the screens show) */
  straightTopSpeed: number;
  /** acceleration from a standing start on a flat straight: mean over the first 0.5 s [m/s²] (the same for every course) */
  accel: number;
  bestLapS: number | null;
  /** Estimated continuous running time on a full battery [min] */
  batteryMinutes: number;
  /** Highest speed / section-limit ratio on the course (corners, waves, jumps): > 1 means it flies off */
  cornerRisk: number;
  massG: number;
  laps: number;
  courseOuts: number;
}

/** a long flat straight: speed and acceleration that do not depend on the course */
const BENCH_STRAIGHT: Course = { id: "bench-straight", name: "直線", segments: [{ kind: "straight", length: 60 }] };

/** Standing start on the flat straight: mean acceleration over the first 0.5 s and the top speed within 12 s. */
export function straightTest(m: MachineSpec): { topSpeed: number; accel: number } {
  const sim = createSimulator({ machine: m, course: BENCH_STRAIGHT, battery: { soc: 1, wear: 0 }, facilities: { charger: "charger-basic" }, recordSamples: false });
  sim.advance("study", 0, 500);
  const accel = sim.state().v / 0.5;
  // then in 0.25 s steps until the speed stops rising (≈ top speed), at most 12 s
  let top = sim.state().v;
  let lastSecond = top;
  for (let ms = 750; ms <= 12_000; ms += 250) {
    sim.advance("study", ms - 250, ms);
    top = Math.max(top, sim.state().v);
    if (ms % 1000 === 0) {
      if (top - lastSecond < top * 0.002) break;
      lastSecond = top;
    }
  }
  return { topSpeed: top, accel };
}

/** 3-minute test run on the course (≈9k steps, a few ms) + the straight test. */
export function benchMachine(m: MachineSpec, course: Course): BenchResult {
  const st = straightTest(m);
  const r = simulate({ machine: m, course, intervals: [{ kind: "study", start: 0, end: 180_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
  const usedSoc = 1 - r.battery.soc;
  const batteryMinutes = usedSoc > 0 ? Math.min(999, (3 / usedSoc) * 0.92) : 999;
  return {
    topSpeed: r.maxSpeed,
    straightTopSpeed: st.topSpeed,
    accel: st.accel,
    bestLapS: r.bestLapS,
    batteryMinutes,
    cornerRisk: r.courseOuts > 0 ? Math.max(1.01, r.peakRisk) : r.peakRisk,
    laps: r.laps,
    courseOuts: r.courseOuts,
    massG: (m.baseMassKg + m.motor.massKg + m.battery.massKg) * 1000,
  };
}
