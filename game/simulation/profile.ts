/**
 * Unrolled track profile for the body dynamics: the lap is sampled every DS metres of track; each sample
 * stores the horizontal run X (plan-view distance along the line), the road height Z, whether there is
 * road (gaps of jumps have none), plan curvature, bank and roughness. The body moves in the (X, Z)
 * plane of this unrolled profile, so slopes, crests, humps and gaps act on it physically.
 */
import { compileCourse, expandSegments, segmentAt, type Course } from "../circuits/course";
import { courseGeometry } from "../circuits/geometry";

export const DS = 0.005;
/** half-width of the rounded transition between pieces [m] */
export const TRANSITION = 0.04;

export interface TrackProfile {
  lapLength: number;
  runLength: number;
  n: number;
  /** horizontal run at sample i */
  X: Float64Array;
  Z: Float64Array;
  /** 1 = road present, 0 = gap */
  road: Uint8Array;
  /** signed plan curvature [1/m] (+ = left) */
  kappa: Float64Array;
  /** bank angle toward the inside of the turn [rad] (negative = reverse bank) */
  bank: Float64Array;
  /** roughness (washboard / rocking walls / digital joints) */
  scrub: Float64Array;
  cornerFactor: Float64Array;
  /** 1 where the profile is a straight line in (X, Z) over the next/previous few cm (fast path allowed) */
  smooth: Uint8Array;
  /** compiled segment index at sample i */
  seg: Int32Array;
}

export function buildProfile(course: Course): TrackProfile {
  const g = courseGeometry(course);
  const cc = compileCourse(course);
  const n = Math.ceil(g.lapLength / DS) + 1;
  const X = new Float64Array(n);
  const Z = new Float64Array(n);
  const road = new Uint8Array(n);
  const kappa = new Float64Array(n);
  const bank = new Float64Array(n);
  const scrub = new Float64Array(n);
  const cornerFactor = new Float64Array(n);
  const seg = new Int32Array(n);
  let prev = g.poseAt(0);
  let hint = 0;
  for (let i = 0; i < n; i++) {
    const s = Math.min(i * DS, g.lapLength - 1e-9);
    const p = g.poseAt(s);
    X[i] = i === 0 ? 0 : X[i - 1] + Math.hypot(p.x - prev.x, p.y - prev.y);
    Z[i] = p.z;
    prev = p;
    hint = segmentAt(cc, s, hint);
    const sg = cc.segments[hint];
    seg[i] = hint;
    const sec = g.sections[hint];
    road[i] = sec?.air ? 0 : 1;
    const dir = sec && sec.kind === "corner" ? pieceDir(course, hint) : 1;
    kappa[i] = isFinite(sg.radius) ? dir / sg.radius : 0;
    bank[i] = sg.bank;
    scrub[i] = sg.scrub;
    cornerFactor[i] = sg.cornerFactor;
  }
  // real track pieces meet with rounded transitions, not sharp kinks: smooth the height with a ±TRANSITION
  // window (gaussian), never across a gap
  const half = Math.round(TRANSITION / DS);
  const weights = Array.from({ length: 2 * half + 1 }, (_, k) => Math.exp(-(((k - half) / (half / 2)) ** 2) / 2));
  const Zs = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    if (!road[i]) {
      Zs[i] = Z[i];
      continue;
    }
    let sw = 0, sz = 0;
    for (let k = -half; k <= half; k++) {
      const j = i + k;
      if (j < 0 || j >= n) continue;
      if (!road[j]) continue;
      // do not reach across a gap
      let blocked = false;
      for (let q = Math.min(i, j); q <= Math.max(i, j); q++) if (!road[q]) blocked = true;
      if (blocked) continue;
      const w = weights[k + half];
      sw += w;
      sz += w * Z[j];
    }
    Zs[i] = sw > 0 ? sz / sw : Z[i];
  }
  Z.set(Zs);
  // smoothness: second difference of Z over ±4 cm is ~0 and the road is continuous
  const smooth = new Uint8Array(n);
  const w = Math.round(0.04 / DS);
  for (let i = 0; i < n; i++) {
    let ok = 1;
    for (let k = -w; k <= w && ok; k += 2) {
      const a = (i + k - 2 + n) % n, b = (i + k + n) % n, c = (i + k + 2) % n;
      if (!road[b]) ok = 0;
      else if (Math.abs(Z[a] - 2 * Z[b] + Z[c]) > 2e-6) ok = 0;
    }
    smooth[i] = ok;
  }
  return { lapLength: g.lapLength, runLength: X[n - 1], n, X, Z, road, kappa, bank, scrub, cornerFactor, smooth, seg };
}

const dirCache = new WeakMap<Course, number[]>();
function pieceDir(course: Course, i: number): number {
  let d = dirCache.get(course);
  if (!d) {
    d = expandSegments(course.segments).map((p) => (p.kind === "corner" ? Math.sign(p.angleDeg) || 1 : 0));
    dirCache.set(course, d);
  }
  return d[i] ?? 1;
}

/** Index of the sample at track distance s (wrapped). */
export function sampleAt(p: TrackProfile, s: number): number {
  const L = p.lapLength;
  const sm = ((s % L) + L) % L;
  return Math.min(p.n - 1, Math.floor(sm / DS));
}

/** Road height and slope at horizontal run x (wrapped), searching from sample hint. Returns sample index too. */
export function roadAt(p: TrackProfile, x: number, hint: number): { z: number; slope: number; i: number; road: number } {
  const R = p.runLength;
  let xr = ((x % R) + R) % R;
  let i = Math.max(0, Math.min(p.n - 2, hint));
  while (i < p.n - 2 && p.X[i + 1] < xr) i++;
  while (i > 0 && p.X[i] > xr) i--;
  const x0 = p.X[i], x1 = p.X[i + 1];
  const t = x1 > x0 ? (xr - x0) / (x1 - x0) : 0;
  const z = p.Z[i] + (p.Z[i + 1] - p.Z[i]) * t;
  const slope = x1 > x0 ? Math.atan2(p.Z[i + 1] - p.Z[i], x1 - x0) : 0;
  return { z, slope, i, road: p.road[i] & p.road[i + 1] };
}
