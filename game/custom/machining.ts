/**
 * Hands-on body machining (pure): the player drills holes, sands the shell, sprays and draws on the
 * body in 3D. Every action is stored as an operation in the machine's model space (metres, y up,
 * +x forward, origin at the ground between the axles); the performance effect is computed from the
 * operations alone, so the same work always gives the same machine (the server can recompute it).
 *
 *   drill  : removes a disc of shell   m = π r² · t · ρ
 *   sand   : thins the shell locally   m = π r² · depth · ρ  (depth ≤ what is left of the shell there)
 *   spray / pen : paint only (a little mass: 0.02 mm of paint)
 * Mass taken from high up lowers the centre of gravity; taking away too much weakens the shell
 * (strength), and a weak shell cracks on hard landings.
 */

export type Vec3 = [number, number, number];

export type WorkOp =
  | { t: "drill"; p: Vec3; n: Vec3; r: number }
  | { t: "sand"; p: Vec3; n: Vec3; r: number; d: number }
  | { t: "paint"; p: Vec3; n: Vec3; r: number; color: string; soft: boolean };

export interface MachineWork {
  ops: WorkOp[];
}

export const SHELL = {
  /** polycarbonate-like body shell thickness [m] and density [kg/m³] */
  thickness: 0.0012,
  density: 1200,
  /** outer shell area of a body [m²] (about 150 × 75 mm footprint, wrapped) */
  area: 0.022,
  /** paint layer [m] */
  paint: 0.00002,
  /** limits so a save stays small and the shader can show every hole */
  maxOps: 1500,
  maxHoles: 48,
  drillRadii: [0.001, 0.0015, 0.0025, 0.004, 0.005] as const,
};

export interface WorkEffect {
  /** mass removed (negative = added by paint) [kg] */
  massRemovedKg: number;
  /** change of the centre-of-gravity height [m] (negative = lower) */
  cgDelta: number;
  /** 0.2..1: how much the shell can take on hard landings */
  strength: number;
  holes: number;
  /** share of the shell area cut or sanded through */
  removedShare: number;
}

const EMPTY: WorkEffect = { massRemovedKg: 0, cgDelta: 0, strength: 1, holes: 0, removedShare: 0 };

/**
 * Effect of the work on a machine with the given total mass and CG height. Sanding at the same spot
 * cannot go deeper than the shell; a hole through a sanded spot only removes what was left.
 */
export function workEffect(work: MachineWork | undefined, totalMassKg: number, cgHeight: number): WorkEffect {
  if (!work || !work.ops.length) return EMPTY;
  const rho = SHELL.density;
  let removed = 0;
  let moment = 0; // Σ m·y of removed mass
  let cutArea = 0;
  let sandVol = 0;
  let holes = 0;
  // sanding depth already taken around each sand spot (coarse 5 mm grid)
  const sanded = new Map<string, number>();
  const key = (p: Vec3) => `${Math.round(p[0] / 0.005)},${Math.round(p[1] / 0.005)},${Math.round(p[2] / 0.005)}`;
  for (const op of work.ops) {
    if (op.t === "drill") {
      const left = SHELL.thickness - (sanded.get(key(op.p)) ?? 0);
      const m = Math.PI * op.r * op.r * Math.max(0, left) * rho;
      removed += m;
      moment += m * op.p[1];
      cutArea += Math.PI * op.r * op.r;
      holes++;
    } else if (op.t === "sand") {
      const k = key(op.p);
      const done = sanded.get(k) ?? 0;
      const depth = Math.max(0, Math.min(op.d, SHELL.thickness * 0.75 - done)); // never sand through
      sanded.set(k, done + depth);
      const m = Math.PI * op.r * op.r * depth * rho;
      removed += m;
      moment += m * op.p[1];
      sandVol += Math.PI * op.r * op.r * depth;
    } else {
      const m = Math.PI * op.r * op.r * SHELL.paint * 1100;
      removed -= m;
      moment -= m * op.p[1];
    }
  }
  const after = Math.max(1e-6, totalMassKg - removed);
  // CG of the remaining machine: (M·h − Σ m·y) / (M − Σ m)
  const cgNew = (totalMassKg * cgHeight - moment) / after;
  const removedShare = cutArea / SHELL.area + (sandVol / (SHELL.area * SHELL.thickness)) * 0.6;
  const strength = Math.max(0.2, Math.min(1, 1 - 2.5 * removedShare));
  return { massRemovedKg: removed, cgDelta: cgNew - cgHeight, strength, holes, removedShare };
}

/** Validate and append an operation (pure). */
export function addOp(work: MachineWork | undefined, op: WorkOp): { ok: true; work: MachineWork } | { ok: false; error: string } {
  const ops = work?.ops ?? [];
  if (ops.length >= SHELL.maxOps) return { ok: false, error: "これ以上は加工できません（記録がいっぱいです）" };
  const inside = op.p.every((x) => Number.isFinite(x) && Math.abs(x) < 0.3);
  const len = Math.hypot(...op.n);
  if (!inside || !op.n.every(Number.isFinite) || len < 0.5 || len > 1.5) return { ok: false, error: "位置が正しくありません" };
  if (op.r <= 0 || op.r > 0.012) return { ok: false, error: "大きさが正しくありません" };
  if (op.t === "drill" && ops.filter((o) => o.t === "drill").length >= SHELL.maxHoles) return { ok: false, error: `穴は${SHELL.maxHoles}個までです` };
  if (op.t === "paint" && !/^#[0-9a-fA-F]{6}$/.test(op.color)) return { ok: false, error: "色が正しくありません" };
  return { ok: true, work: { ops: [...ops, op] } };
}
