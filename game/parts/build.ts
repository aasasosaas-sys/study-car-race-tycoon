/** Assemble a MachineSpec from a base machine + equipped parts, and quick performance bench. */
import type { Course } from "../circuits/course";
import type { MachineSpec } from "../machines/types";
import { simulate } from "../simulation/run";
import { cornerSpeedLimit } from "../simulation/run";
import { getPart, STARTER_PARTS, type PartCategory } from "./catalog";

export type Equipped = Record<PartCategory, string>;

/** Base values are those of the starter parts; parts replace or adjust them. */
export function buildMachine(base: MachineSpec, equipped: Partial<Equipped>): MachineSpec {
  const eq = { ...STARTER_PARTS, ...equipped };
  const m: MachineSpec = { ...base };
  let extraMass = 0;
  let cgDelta = 0;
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
        m.drivetrainEfficiency = p.efficiency;
        break;
      case "tire":
        // CG moves with the axle height (half of the radius change is a fair toy-scale estimate)
        cgDelta += (p.radius - base.tireRadius) * 0.9;
        m.tireRadius = p.radius;
        m.rollingResistance = p.rollingResistance;
        extraMass += p.massKg;
        break;
      case "roller":
        m.rollerSpan = p.span;
        m.rollerFriction = p.friction;
        extraMass += p.massKg;
        break;
    }
  }
  m.baseMassKg = base.baseMassKg + extraMass;
  m.cgHeight = base.cgHeight + cgDelta;
  return m;
}

export interface BenchResult {
  topSpeed: number;
  bestLapS: number | null;
  /** Estimated continuous running time on a full battery [min] */
  batteryMinutes: number;
  /** Tightest corner speed limit on the course vs top speed: > 1 means it can fly off */
  cornerRisk: number;
  massG: number;
}

/** 3-minute test run on the course (≈9k steps, a few ms). */
export function benchMachine(m: MachineSpec, course: Course): BenchResult {
  const r = simulate({ machine: m, course, intervals: [{ kind: "study", start: 0, end: 180_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
  const usedSoc = 1 - r.battery.soc;
  const batteryMinutes = usedSoc > 0 ? Math.min(999, (3 / usedSoc) * 0.92) : 999;
  const radii = course.segments.filter((s) => s.kind === "corner").map((s) => (s.kind === "corner" ? s.radius : Infinity));
  const tightest = radii.length ? Math.min(...radii) : Infinity;
  const limit = cornerSpeedLimit(m, tightest);
  return {
    topSpeed: r.maxSpeed,
    bestLapS: r.bestLapS,
    batteryMinutes,
    cornerRisk: isFinite(limit) ? r.maxSpeed / limit : 0,
    massG: (m.baseMassKg + m.motor.massKg + m.battery.massKg) * 1000,
  };
}
