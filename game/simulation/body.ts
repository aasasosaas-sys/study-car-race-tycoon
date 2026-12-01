/**
 * Rigid-body machine dynamics on the unrolled track profile (pure, deterministic).
 *
 * The machine is a rigid body in the vertical plane (X = horizontal run along the line, Z = height)
 * with pitch θ. Contact points in body coordinates (x forward, z up, origin at the CG):
 *   front / rear tyre (radius r), brake sponge (rear, just above the road), front / rear skid
 *   (bumper underside). Each contact is a spring-damper against the road along its normal, with
 *   friction along the road: tyres transmit the drive (4WD, shared by load, limited by μN) and roll,
 *   the brake sponge and skids slide. Nothing is scripted: crests throw the machine, humps bounce it,
 *   jumps fly a ballistic arc, valleys press the brake onto the road.
 *
 * Cornering: the rollers lean on the wall with force m·v²/r. About the outer roller the machine tips
 * when a⊥·(h_cg − h_roller) > g⊥·span/2 (bank-corrected); then it rolls (dynamic, it can recover in a
 * short corner) and flies off once the roll exceeds the wall. A machine in the air above a curved part
 * of the track has nothing guiding it and flies off too.
 *
 * Mass dampers are separate bodies: each weight slides freely on its bolt (along the chassis' up axis)
 * between two stops. Only the stops (a stiff, lossy contact) and a little bolt friction connect it to the
 * chassis. On a landing the chassis stops, the weight keeps falling and hits the lower stop a moment
 * later, just as the chassis starts to bounce back: the hit cancels the rebound and the energy goes into
 * the dead collision. Every hit is counted with its speed (for the clack sound and the 3D weights).
 * Sliding dampers add roll damping (the roller stay gives on the wall).
 *
 * Tyres, rollers and plates (game/parts/traits.ts): the tyre compound sets grip, stiffness and damping;
 * with two fixed axles the tyres slide sideways in every corner (scrub drag ∝ grip × load × wheelbase/2R);
 * the roller contact height is the tipping lever, extra catches (upper rollers, stabilisers) allow more roll
 * before the machine climbs the wall, rubber rings damp the roll; bending stays narrow the roller span
 * under load; a down-thrust angle presses the machine onto the track in corners and resists climbing.
 */
import { GRAVITY, AIR_DENSITY } from "../config/sim";
import { totalMass, type MachineSpec } from "../machines/types";
import { roadAt, type TrackProfile } from "./profile";

export const BODY = {
  wheelbase: 0.082,
  /** tyre vertical stiffness per axle [N/m] (≈ 22 Hz bounce for a 140 g machine) and damping ratio */
  tyreHz: 22,
  tyreZeta: 0.18,
  /** extra damping ratio at full mass-damper absorption */
  damperZeta: 0.35,
  tyreMu: 0.9,
  brakeMuBase: 0.55,
  skidMu: 0.2,
  /** brake sponge height above the road at rest [m] for strength 0 → 1 */
  brakeHeight: [0.0045, 0.0012] as const,
  skidHeight: 0.007,
  skidX: 0.076,
  brakeX: -0.074,
  rollerHeight: 0.008,
  wallHeight: 0.05,
  /** roll response: natural frequency [rad/s], damping, and the roll at which the rollers clear the wall */
  rollOmega: 26,
  rollZeta: 0.5,
  rollCrit: 0.3,
  /** landing / attitude limits */
  landAngle: 0.6,
  landSpeed: 3.6,
  flipAngle: 1.2,
  /** micro step [s] near features; the settled fast path uses the caller's step */
  microDt: 0.001,
  /** corner scrub of the fixed axles: share of the ideal sliding drag that actually acts (tuning) */
  scrubK: 0.35,
};

/** wall contact height of the rollers */
export const rollerHeightOf = (m: MachineSpec) => m.rollerHeight ?? BODY.rollerHeight;

/** Roller span left on the outside when the stays bend under the wall load (lateral acceleration a⊥). */
export function loadedHalfSpan(m: { rollerSpan: number; stayFlex?: number }, aPerp: number): number {
  const bend = (m.stayFlex ?? 0) * Math.min(1.5, Math.max(0, aPerp) / (3 * GRAVITY));
  return Math.max(0.02, m.rollerSpan / 2 - bend);
}

/** Corner scrub of the two fixed axles: the tyres slide sideways by about (wheelbase/2)/R per metre. */
export const scrubDrag = (grip: number, normal: number, kappa: number) => BODY.scrubK * grip * normal * (BODY.wheelbase / 2) * Math.abs(kappa);

export type OutReason = "wall" | "air-corner" | "landing" | "flip" | "gap" | "stall";
export const OUT_LABEL: Record<OutReason, string> = {
  wall: "コーナーで傾いて壁を乗り越えた",
  "air-corner": "浮いたままコーナーに入った",
  landing: "着地に失敗した",
  flip: "ひっくり返った",
  gap: "すき間に落ちた",
  stall: "坂を登れなかった",
};

export interface BodyState {
  X: number;
  Z: number;
  vx: number;
  vz: number;
  th: number;
  om: number;
  /** roll (outward lean) and its rate */
  phi: number;
  phiDot: number;
  /** profile search hint */
  hint: number;
  /** mass dampers: offset of each weight on its bolt [m] (0 = middle of the play) and its velocity */
  du: number[];
  dw: number[];
  /** stop hits since the caller last cleared them, and the hardest one's speed [m/s] */
  dHits: number;
  dHitV: number;
  /** tyres touching the road last step */
  frontOn: boolean;
  rearOn: boolean;
  /** brake sponge / skids touching (for sound and stats) */
  brakeOn: boolean;
  scrapeOn: boolean;
  /** clearance of the lowest tyre above the road [m] */
  lift: number;
  /** last roll-moment ratio (≥ 1 = tipping) */
  tipRatio: number;
}

export interface BodyParams {
  m: number;
  I: number;
  r: number;
  hcg: number;
  k: number;
  c: number;
  ck: number;
  brakeH: number;
  brakeMu: number;
  skidH: number;
  span: number;
  drag: number;
  rollRes: number;
  bearingLoss: number;
  rollerFriction: number;
  mu: number;
  landSpeed: number;
  /** chassis mass without the loose damper weights */
  mBody: number;
  dampers: DamperParams[];
  rollZeta: number;
  rollerH: number;
  rollCrit: number;
  thrust: number;
  stayFlex: number;
}

interface DamperParams {
  x: number;
  md: number;
  lo: number;
  hi: number;
  ks: number;
  cs: number;
  fr: number;
}

/** stop contact: ~120 Hz on the weight, damping set from the restitution */
const STOP_HZ = 120;

function damperParams(m: MachineSpec): DamperParams[] {
  return (m.massDampers ?? []).filter((d) => d.massKg > 0).map((d) => {
    const ks = d.massKg * (2 * Math.PI * STOP_HZ) ** 2;
    const e = Math.min(0.95, Math.max(0.02, d.restitution));
    const L = Math.log(e);
    const zeta = -L / Math.sqrt(Math.PI ** 2 + L * L);
    return { x: d.x, md: d.massKg, lo: -d.travel / 2, hi: d.travel / 2, ks, cs: 2 * zeta * Math.sqrt(ks * d.massKg), fr: d.massKg * GRAVITY * 0.08 };
  });
}

/** weights resting on their lower stops */
const restDampers = (bp: BodyParams) => bp.dampers.map((d) => d.lo - (d.md * GRAVITY) / d.ks);

/** all weights at rest on their stops (the cheap 1-D path may take over) */
export function dampersSettled(b: BodyState, bp: BodyParams): boolean {
  for (let j = 0; j < bp.dampers.length; j++) if (Math.abs(b.dw[j]) > 0.01 || b.du[j] > bp.dampers[j].lo + 0.0001) return false;
  return true;
}

export function bodyParams(m: MachineSpec): BodyParams {
  const mass = totalMass(m);
  const dampers = damperParams(m);
  const k = (mass / 2) * (2 * Math.PI * (m.tyreHz ?? BODY.tyreHz)) ** 2;
  const zeta = (m.tyreZeta ?? BODY.tyreZeta) + BODY.damperZeta * (m.damper ?? 0);
  const c = 2 * zeta * Math.sqrt(k * (mass / 2));
  const b = m.brake ?? 0;
  const low = m.rideLow ?? 1;
  return {
    m: mass,
    I: mass * (0.155 ** 2 + 0.03 ** 2) / 12,
    r: m.tireRadius,
    hcg: m.cgHeight,
    k,
    c,
    ck: c,
    brakeH: b > 0 ? (BODY.brakeHeight[0] + (BODY.brakeHeight[1] - BODY.brakeHeight[0]) * b) / low : 1,
    brakeMu: BODY.brakeMuBase + 0.6 * b,
    skidH: BODY.skidHeight / low,
    span: m.rollerSpan,
    drag: 0.5 * AIR_DENSITY * m.dragArea,
    rollRes: m.rollingResistance,
    bearingLoss: m.bearingLoss,
    rollerFriction: m.rollerFriction,
    mu: m.tyreGrip ?? BODY.tyreMu,
    // a weakened (heavily drilled / sanded) shell cracks on softer landings
    landSpeed: BODY.landSpeed * (0.55 + 0.45 * (m.bodyStrength ?? 1)),
    mBody: mass - dampers.reduce((a, d) => a + d.md, 0),
    dampers,
    rollZeta: BODY.rollZeta + 0.45 * (m.slideDamper ?? 0) + (m.rollDamping ?? 0),
    rollerH: rollerHeightOf(m),
    // tilted rollers also hold the machine down against climbing the wall
    rollCrit: BODY.rollCrit + (m.rollCatch ?? 0) + 2 * (m.rollerThrust ?? 0),
    thrust: m.rollerThrust ?? 0,
    stayFlex: m.stayFlex ?? 0,
  };
}

/** Body resting on the road at horizontal run x. */
export function restBody(p: TrackProfile, bp: BodyParams, x: number, v: number): BodyState {
  const road = roadAt(p, x, 0);
  const g = road.slope;
  const comp = (bp.m * GRAVITY * Math.cos(g)) / (2 * bp.k);
  const h = bp.hcg - comp;
  return {
    X: x - h * Math.sin(g),
    Z: road.z + h * Math.cos(g),
    vx: v * Math.cos(g),
    vz: v * Math.sin(g),
    th: g,
    om: 0,
    phi: 0,
    phiDot: 0,
    hint: road.i,
    frontOn: true,
    rearOn: true,
    brakeOn: false,
    scrapeOn: false,
    lift: 0,
    tipRatio: 0,
    du: restDampers(bp),
    dw: bp.dampers.map(() => 0),
    dHits: 0,
    dHitV: 0,
  };
}

/** Speed along the road tangent under the body. */
export function trackSpeed(b: BodyState, slope: number): number {
  return b.vx * Math.cos(slope) + b.vz * Math.sin(slope);
}

interface StepEnv {
  driveForce: number;
  kappa: number;
  bank: number;
  scrub: number;
  cornerFactor: number;
  rough: number;
}

/**
 * Advance the body by dt with micro steps. Returns a course-out reason or null.
 * `env.driveForce` is the motor force available at the wheels [N] for the current speed.
 */
export function stepBody(p: TrackProfile, bp: BodyParams, b: BodyState, dt: number, env: StepEnv): OutReason | null {
  const n = Math.max(1, Math.round(dt / BODY.microDt));
  const h = dt / n;
  for (let i = 0; i < n; i++) {
    const out = microStep(p, bp, b, h, env);
    if (out) return out;
  }
  return null;
}

// contact points in body coordinates
function points(bp: BodyParams) {
  const L = BODY.wheelbase / 2;
  return [
    { kind: 0, x: L, z: bp.r - bp.hcg }, // front tyre (wheel centre)
    { kind: 0, x: -L, z: bp.r - bp.hcg }, // rear tyre
    { kind: 1, x: BODY.brakeX, z: bp.brakeH - bp.hcg }, // brake sponge
    { kind: 2, x: BODY.skidX, z: bp.skidH - bp.hcg }, // front skid
    { kind: 2, x: -BODY.skidX, z: bp.skidH - bp.hcg }, // rear skid
  ];
}
const cache = new WeakMap<BodyParams, ReturnType<typeof points>>();

function microStep(p: TrackProfile, bp: BodyParams, b: BodyState, h: number, env: StepEnv): OutReason | null {
  const pts = cache.get(bp) ?? (cache.set(bp, points(bp)), cache.get(bp)!);
  const ct = Math.cos(b.th), st = Math.sin(b.th);
  let Fx = 0, Fz = -bp.m * GRAVITY, T = 0;
  let nTyre = 0;
  const N = [0, 0, 0, 0, 0];
  const geo: { px: number; pz: number; nx: number; nz: number; tx: number; tz: number; vt: number }[] = [];
  let wasAir = !b.frontOn && !b.rearOn;
  let landingImpact = 0;
  let minClear = Infinity;
  let groundSlope = b.th;
  let anyRoad = false;
  b.brakeOn = false;
  b.scrapeOn = false;
  for (let k = 0; k < pts.length; k++) {
    const q = pts[k];
    const wx = b.X + q.x * ct - q.z * st;
    const wz = b.Z + q.x * st + q.z * ct;
    const road = roadAt(p, wx, b.hint);
    if (k === 0) b.hint = road.i;
    const g = road.slope;
    const cg = Math.cos(g), sg = Math.sin(g);
    const nx = -sg, nz = cg, tx = cg, tz = sg;
    const dist = (wz - road.z) * cg; // height of the point (wheel centre for tyres) above the road along the normal
    const pen = (q.kind === 0 ? bp.r : 0) - dist;
    if (q.kind === 0) {
      minClear = Math.min(minClear, -pen);
      if (road.road) anyRoad = true;
      groundSlope = k === 0 ? g : (groundSlope + g) / 2; // mean slope under the two tyres
    }
    // velocity of the contact point
    const rx = wx - b.X, rz = wz - b.Z;
    const vpx = b.vx - b.om * rz, vpz = b.vz + b.om * rx;
    const vn = vpx * nx + vpz * nz;
    const vt = vpx * tx + vpz * tz;
    geo.push({ px: wx - (q.kind === 0 ? bp.r * nx : 0), pz: wz - (q.kind === 0 ? bp.r * nz : 0), nx, nz, tx, tz, vt });
    if (!road.road || pen <= 0) continue;
    const stiff = q.kind === 0 ? bp.k : bp.k * 0.6;
    const damp = q.kind === 0 ? bp.c : bp.c * 0.6;
    const Nk = Math.max(0, stiff * pen - damp * vn);
    N[k] = Nk;
    if (q.kind === 0) {
      nTyre += Nk;
      if (wasAir && -vn > landingImpact) landingImpact = -vn;
    } else if (q.kind === 1) b.brakeOn = true;
    else b.scrapeOn = true;
  }
  // tangential forces
  for (let k = 0; k < pts.length; k++) {
    const Nk = N[k];
    if (Nk <= 0) continue;
    const q = pts[k], gq = geo[k];
    let Ft: number;
    const sgn = Math.tanh(gq.vt / 0.05);
    if (q.kind === 0) {
      const share = nTyre > 0 ? Nk / nTyre : 0;
      Ft = env.driveForce * share - bp.rollRes * Nk * sgn - bp.bearingLoss * gq.vt * share;
      const lim = bp.mu * Nk;
      if (Ft > lim) Ft = lim;
      if (Ft < -lim) Ft = -lim;
    } else {
      Ft = -(q.kind === 1 ? bp.brakeMu : BODY.skidMu) * Nk * sgn;
    }
    const fx = Nk * gq.nx + Ft * gq.tx;
    const fz = Nk * gq.nz + Ft * gq.tz;
    Fx += fx;
    Fz += fz;
    T += (gq.px - b.X) * fz - (gq.pz - b.Z) * fx;
  }
  // air drag, wall-roller friction, roughness — along the velocity
  const sp = Math.hypot(b.vx, b.vz);
  if (sp > 1e-6) {
    const along = Math.abs(env.kappa) > 0 ? bp.rollerFriction * bp.m * sp * sp * Math.abs(env.kappa) * (1 + bp.thrust) + scrubDrag(bp.mu, nTyre, env.kappa) : 0;
    const rough = env.scrub > 0 ? env.rough * bp.m * sp * sp * env.scrub : 0;
    const drag = bp.drag * sp * sp + along + rough;
    Fx -= (drag * b.vx) / sp;
    Fz -= (drag * b.vz) / sp;
  }
  // down-thrust: tilted rollers turn part of the wall's push into a push down onto the track
  if (bp.thrust > 0 && env.kappa !== 0 && b.lift < BODY.wallHeight - bp.rollerH) Fz -= bp.m * sp * sp * Math.abs(env.kappa) * Math.tan(bp.thrust);
  // mass dampers: the weights push on the chassis only through their stops (and a little bolt friction)
  const nbx = -st, nbz = ct; // chassis up axis
  const nd = bp.dampers.length;
  const Fd = nd ? new Array<number>(nd) : null;
  for (let j = 0; j < nd; j++) {
    const d = bp.dampers[j];
    const u = b.du[j], w = b.dw[j];
    let F = 0;
    if (u < d.lo) F = Math.max(0, d.ks * (d.lo - u) - d.cs * w);
    else if (u > d.hi) F = Math.min(0, -d.ks * (u - d.hi) - d.cs * w);
    F -= d.fr * Math.tanh(w / 0.02);
    Fd![j] = F;
    // the chassis gets the reaction instead of carrying the weight's own weight
    const fb = -F + d.md * GRAVITY * ct;
    Fx += fb * nbx;
    Fz += fb * nbz;
    T += d.x * fb;
  }
  // along the chassis the weights move with it (on the bolt); across, only the chassis itself
  const Ft = Fx * ct + Fz * st;
  const Fn = Fx * nbx + Fz * nbz;
  const at = Ft / bp.m;
  const an = Fn / bp.mBody;
  const alpha = T / bp.I;
  b.vx += (at * ct + an * nbx) * h;
  b.vz += (at * st + an * nbz) * h;
  b.om += alpha * h;
  for (let j = 0; j < nd; j++) {
    const d = bp.dampers[j];
    const u0 = b.du[j];
    b.dw[j] += (Fd![j] / d.md - GRAVITY * ct - an - alpha * d.x) * h;
    b.du[j] += b.dw[j] * h;
    const u = b.du[j];
    // a new hit on a stop
    if ((u < d.lo && u0 >= d.lo) || (u > d.hi && u0 <= d.hi)) {
      const sp = Math.abs(b.dw[j]);
      if (sp > 0.03) {
        b.dHits++;
        if (sp > b.dHitV) b.dHitV = sp;
      }
    }
  }
  b.X += b.vx * h;
  b.Z += b.vz * h;
  b.th += b.om * h;
  b.frontOn = N[0] > 0;
  b.rearOn = N[1] > 0;
  b.lift = Math.max(0, minClear);

  // ---- course-out checks
  const rel = b.th - groundSlope;
  if (Math.abs(rel) > BODY.flipAngle) return "flip";
  if (landingImpact > 0 && (Math.abs(rel) > BODY.landAngle || landingImpact > bp.landSpeed)) return "landing";
  if (!anyRoad && b.lift > 0.025) {
    // fell below the edge of a gap
    const road = roadAt(p, b.X, b.hint);
    if (!road.road && b.Z - bp.hcg < road.z - 0.02) return "gap";
  }
  // cornering roll
  const v = trackSpeed(b, groundSlope);
  const a = v * v * Math.abs(env.kappa);
  const beta = env.bank;
  const aPerp = a * Math.cos(beta) - GRAVITY * Math.sin(beta);
  const gPerp = GRAVITY * Math.cos(beta) + a * Math.sin(beta);
  const lever = Math.max(0.002, bp.hcg - bp.rollerH);
  const half = loadedHalfSpan({ rollerSpan: bp.span, stayFlex: bp.stayFlex }, aPerp);
  const ratio = gPerp > 0 ? (aPerp * lever) / (gPerp * half * env.cornerFactor) : 10;
  b.tipRatio = Math.max(0, ratio);
  const W = BODY.rollOmega;
  const drive = ratio > 1 || b.phi > 0 ? W * W * (ratio - 1) : 0;
  b.phiDot += (drive - 2 * bp.rollZeta * W * b.phiDot) * h;
  b.phi += b.phiDot * h;
  if (b.phi < 0) {
    b.phi = 0;
    if (b.phiDot < 0) b.phiDot = 0;
  }
  if (b.phi > bp.rollCrit) return "wall";
  if (Math.abs(env.kappa) > 0 && b.lift > BODY.wallHeight - bp.rollerH - 0.012) return "air-corner";
  return null;
}
