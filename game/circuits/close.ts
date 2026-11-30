/**
 * Close a free-form layout automatically: append the shortest corner–straight–corner (Dubins CSC)
 * path from where the layout ends back to the start line (origin, heading 0), and fold any height
 * difference into that straight as a gentle slope. Lets courses be designed as free sequences of
 * sections (S-bends, hairpins, crossovers) without hand-balancing every length.
 */
import type { Segment } from "./course";
import { courseGeometry } from "./geometry";

const TAU = Math.PI * 2;
const mod = (a: number) => ((a % TAU) + TAU) % TAU;

interface Csc {
  type: "LSL" | "RSR" | "LSR" | "RSL";
  t: number;
  p: number;
  q: number;
}

/** Shortest CSC path from pose A to pose B (normalised by radius r): angles t, q [rad], straight p·r. */
function dubinsCsc(ax: number, ay: number, ah: number, bx: number, by: number, bh: number, r: number): Csc | null {
  const all = dubinsAll(ax, ay, ah, bx, by, bh, r);
  return all.length ? all[0] : null;
}

/** All valid CSC candidates, shortest first. */
function dubinsAll(ax: number, ay: number, ah: number, bx: number, by: number, bh: number, r: number): Csc[] {
  const dx = bx - ax;
  const dy = by - ay;
  const d = Math.hypot(dx, dy) / r;
  const th = Math.atan2(dy, dx);
  const a = mod(ah - th);
  const b = mod(bh - th);
  const sa = Math.sin(a), sb = Math.sin(b), ca = Math.cos(a), cb = Math.cos(b);
  const cab = Math.cos(a - b);
  const out: Csc[] = [];
  {
    const p2 = 2 + d * d - 2 * cab + 2 * d * (sa - sb);
    if (p2 >= 0) {
      const tmp = Math.atan2(cb - ca, d + sa - sb);
      out.push({ type: "LSL", t: mod(-a + tmp), p: Math.sqrt(p2), q: mod(b - tmp) });
    }
  }
  {
    const p2 = 2 + d * d - 2 * cab + 2 * d * (sb - sa);
    if (p2 >= 0) {
      const tmp = Math.atan2(ca - cb, d - sa + sb);
      out.push({ type: "RSR", t: mod(a - tmp), p: Math.sqrt(p2), q: mod(-b + tmp) });
    }
  }
  {
    const p2 = -2 + d * d + 2 * cab + 2 * d * (sa + sb);
    if (p2 >= 0) {
      const p = Math.sqrt(p2);
      const tmp = Math.atan2(-ca - cb, d + sa + sb) - Math.atan2(-2, p);
      out.push({ type: "LSR", t: mod(-a + tmp), p, q: mod(-mod(b) + tmp) });
    }
  }
  {
    const p2 = d * d - 2 + 2 * cab - 2 * d * (sa + sb);
    if (p2 >= 0) {
      const p = Math.sqrt(p2);
      const tmp = Math.atan2(ca + cb, d - sa - sb) - Math.atan2(2, p);
      out.push({ type: "RSL", t: mod(a - tmp), p, q: mod(mod(b) - tmp) });
    }
  }
  return out.sort((x, y) => x.t + x.p + x.q - (y.t + y.p + y.q));
}

export interface CloseOptions {
  /** radius of the two closing corners [m] */
  radius?: number;
  /** straight run kept before the start line (the end of the closing path) [m] */
  homeStraight?: number;
}

/** Return `segments` followed by the closing path back to the start line. */
export function closeLoop(segments: Segment[], opts: CloseOptions = {}): Segment[] {
  const r0 = opts.radius ?? 0.5;
  const home = opts.homeStraight ?? 0.6;
  const g = courseGeometry({ id: "probe", name: "", segments: segments.length ? segments : [{ kind: "straight", length: 0.001 }] });
  const end = segments.length ? g.poseAt(g.lapLength - 1e-9) : { x: 0, y: 0, z: 0, heading: 0 };
  const dz = -end.z;
  // try every corner–straight–corner combination at a few radii; take the shortest that does not cross
  // the layout at the same height (the shortest one alone can loop around through the track)
  const tries: Segment[][] = [];
  for (const r of [r0, r0 * 1.3, r0 * 1.7, r0 * 2.2]) {
    for (const path of dubinsAll(end.x, end.y, end.heading, -home, 0, 0, r)) {
      const turn = (ch: string, ang: number): Segment[] => (ang > 1e-6 ? [{ kind: "corner", radius: r, angleDeg: ((ch === "L" ? 1 : -1) * ang * 180) / Math.PI }] : []);
      const run = path.p * r;
      if (Math.abs(dz) > 1e-6 && run < Math.abs(dz) / Math.tan((25 * Math.PI) / 180)) continue;
      const mid: Segment[] =
        Math.abs(dz) < 1e-6 ? (run > 1e-6 ? [{ kind: "straight", length: run }] : []) : [{ kind: "slope", length: Math.hypot(run, dz), gradeDeg: (Math.atan2(dz, run) * 180) / Math.PI }];
      tries.push([...segments, ...turn(path.type[0], path.t), ...mid, ...turn(path.type[2], path.q), { kind: "straight", length: home }]);
    }
  }
  if (!tries.length) throw new Error(`closeLoop: no closing path (height ${dz.toFixed(2)} m too large?)`);
  const len = (s: Segment[]) => courseGeometry({ id: "l", name: "", segments: s }).lapLength;
  const ordered = tries.map((s) => ({ s, L: len(s) })).sort((a, b) => a.L - b.L);
  for (const c of ordered.slice(0, 12)) if (findOverlaps(c.s, { step: 0.08 }).length === 0) return c.s;
  return ordered[0].s;
}

/**
 * Plan-view overlaps: two parts of the track that are far apart along the lap but closer than a lane
 * in plan, without enough height between them to pass under. Returns sample pairs (empty = clean).
 */
export function findOverlaps(segments: Segment[], opts: { clearance?: number; minHeight?: number; step?: number } = {}) {
  const clear = opts.clearance ?? 0.13;
  const minH = opts.minHeight ?? 0.07;
  const step = opts.step ?? 0.05;
  const g = courseGeometry({ id: "probe", name: "", segments });
  const n = Math.floor(g.lapLength / step);
  const pts = Array.from({ length: n }, (_, i) => ({ s: i * step, ...g.poseAt(i * step) }));
  const hits: { s1: number; s2: number; dz: number }[] = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const along = Math.min(pts[j].s - pts[i].s, g.lapLength - (pts[j].s - pts[i].s));
      if (along < 0.6) continue;
      if (Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) < clear && Math.abs(pts[i].z - pts[j].z) < minH) hits.push({ s1: pts[i].s, s2: pts[j].s, dz: pts[i].z - pts[j].z });
    }
  }
  return hits;
}
