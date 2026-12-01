/**
 * What a "damper" part physically is. Mass dampers are loose weights on a bolt: when the chassis is
 * thrown up or lands, the weight lags behind, then slams into its stop — that late, dead hit takes the
 * bounce out of the chassis (and makes the typical heavy metallic clack). Sliding dampers let the roller
 * stay give sideways. A balance weight is just a fixed weight.
 */
import type { MassDamperSpec } from "../machines/types";
import type { Part } from "./catalog";

export type DamperKind = "none" | "bumper" | "side" | "ball" | "slim" | "slide" | "fixed";

export function damperKind(id: string): DamperKind {
  if (id === "damper-none") return "none";
  if (id.startsWith("damper-slide")) return "slide";
  if (id.includes("balance-weight")) return "fixed";
  if (id.includes("ball")) return "ball";
  if (id.includes("side")) return "side";
  if (id.includes("slim")) return "slim";
  return "bumper";
}

/** Mount position (same place the 3D model draws them, three/machines/partVisuals.ts). */
export const DAMPER_X = { front: 0.062, rear: -0.062, side: 0 };

/** one weight on the front bumper, one on the rear (the usual set): no pitch from the weights themselves */
const pair = (moving: number, travel: number, restitution: number): MassDamperSpec[] => [
  { x: DAMPER_X.front, massKg: moving / 2, travel, restitution },
  { x: DAMPER_X.rear, massKg: moving / 2, travel, restitution },
];

/** The moving weights of a damper part (empty for slide dampers / fixed weights). */
export function massDampersOf(p: Extract<Part, { category: "damper" }>): MassDamperSpec[] {
  const kind = damperKind(p.id);
  // most of the part's mass is the weight itself; bolts and stays are fixed
  const moving = p.massKg * 0.8;
  switch (kind) {
    case "bumper":
      return pair(moving, Number(process.env.DT ?? 0.003), Number(process.env.DE ?? 0.2));
    case "slim":
      return pair(moving, 0.002, 0.2);
    case "side":
      return [{ x: DAMPER_X.side, massKg: moving, travel: 0.0016, restitution: 0.3 }];
    case "ball":
      // the ball joint lets the whole block swing: long travel, very dead
      return pair(moving, 0.0045, 0.1);
    default:
      return [];
  }
}
