/** Course layout as a sequence of segments along the racing line (pure data + lookup). */

/**
 * Section types (modelled on the pieces used on real Mini 4WD tracks):
 * - straight / corner (optionally banked) / slope
 * - wave: smooth up-and-down humps (fast machines get airborne); `washboard` style = tiny bumps that rob speed
 * - jump: ramp up, then the machine flies and lands on a down ramp (too fast → overshoots the landing and flies off)
 * - lanechange: the over-bridge of a crossover lane change (ramp up, bridge, ramp down)
 * Corners turn left for positive angles. Lengths are along the track [m].
 */
export type Segment =
  | { kind: "straight"; length: number }
  | { kind: "corner"; radius: number; angleDeg: number; bankDeg?: number }
  | { kind: "slope"; length: number; gradeDeg: number }
  | { kind: "wave"; length: number; /** peak height [m] */ amplitude: number; /** hump spacing [m]; length should be a multiple */ wavelength: number; style?: "wave" | "washboard" }
  | { kind: "jump"; rampLength: number; rampDeg: number; landLength: number }
  | { kind: "lanechange"; rampLength: number; rampDeg: number; bridgeLength: number };

export interface Course {
  id: string;
  name: string;
  /** One-line description for the course select screen */
  description?: string;
  /** Lifetime study hours needed to unlock (0 = from the start) */
  unlockHours?: number;
  segments: Segment[];
}

/** Primitive piece after expanding composite sections (jump, lane change). */
export type Piece =
  | { kind: "straight"; length: number }
  | { kind: "corner"; radius: number; angleDeg: number; bankDeg: number }
  | { kind: "slope"; length: number; gradeDeg: number; launch?: boolean }
  | { kind: "wave"; length: number; amplitude: number; wavelength: number; style: "wave" | "washboard" };

export interface CompiledSegment {
  start: number;
  end: number;
  /** Corner radius [m] or Infinity for straights/slopes */
  radius: number;
  /** Grade [rad], positive = uphill */
  grade: number;
  /** Bank angle [rad] (corners) */
  bank: number;
  /** Peak vertical curvature of a wave section [1/m] (0 elsewhere, also 0 for washboards) */
  waveKappa: number;
  /** Washboard roughness (bump height / spacing): robs speed but does not throw the machine off */
  scrub: number;
  /** Jump: the machine leaves the ramp at the start of this (landing) segment with this launch angle [rad] */
  launch: number | null;
  /** Horizontal length of the landing zone [m] (jump) */
  landZone: number;
}

export interface CompiledCourse {
  id: string;
  lapLength: number;
  segments: CompiledSegment[];
}

export function expandSegments(segs: Segment[]): Piece[] {
  const out: Piece[] = [];
  for (const s of segs) {
    switch (s.kind) {
      case "corner":
        out.push({ kind: "corner", radius: s.radius, angleDeg: s.angleDeg, bankDeg: s.bankDeg ?? 0 });
        break;
      case "wave":
        out.push({ kind: "wave", length: s.length, amplitude: s.amplitude, wavelength: s.wavelength, style: s.style ?? "wave" });
        break;
      case "jump":
        out.push({ kind: "slope", length: s.rampLength, gradeDeg: s.rampDeg });
        out.push({ kind: "slope", length: s.landLength, gradeDeg: -Math.asin(Math.min(1, (s.rampLength * Math.sin((s.rampDeg * Math.PI) / 180)) / s.landLength)) * (180 / Math.PI), launch: true });
        break;
      case "lanechange":
        out.push({ kind: "slope", length: s.rampLength, gradeDeg: s.rampDeg });
        out.push({ kind: "straight", length: s.bridgeLength });
        out.push({ kind: "slope", length: s.rampLength, gradeDeg: -s.rampDeg });
        break;
      default:
        out.push(s);
    }
  }
  return out;
}

export function pieceLength(p: Piece): number {
  return p.kind === "corner" ? (p.radius * Math.PI * Math.abs(p.angleDeg)) / 180 : p.length;
}

/** Horizontal (plan view) length of a straight-ish piece */
export function pieceRun(p: Piece): number {
  if (p.kind === "slope") return p.length * Math.cos((p.gradeDeg * Math.PI) / 180);
  return pieceLength(p);
}

export function segmentLength(s: Segment): number {
  return expandSegments([s]).reduce((a, p) => a + pieceLength(p), 0);
}

const RAD = Math.PI / 180;

export function compileCourse(c: Course): CompiledCourse {
  let at = 0;
  const pieces = expandSegments(c.segments);
  const segments = pieces.map((p, i) => {
    const len = pieceLength(p);
    const seg: CompiledSegment = {
      start: at,
      end: at + len,
      radius: p.kind === "corner" ? p.radius : Infinity,
      grade: p.kind === "slope" ? p.gradeDeg * RAD : 0,
      bank: p.kind === "corner" ? p.bankDeg * RAD : 0,
      waveKappa: p.kind === "wave" && p.style === "wave" ? (p.amplitude / 2) * ((2 * Math.PI) / p.wavelength) ** 2 : 0,
      scrub: p.kind === "wave" && p.style === "washboard" ? p.amplitude / p.wavelength : 0,
      launch: null,
      landZone: 0,
    };
    if (p.kind === "slope" && p.launch) {
      const ramp = pieces[i - 1];
      seg.launch = ramp && ramp.kind === "slope" ? ramp.gradeDeg * RAD : 0;
      seg.landZone = pieceRun(p);
    }
    at += len;
    return seg;
  });
  return { id: c.id, lapLength: at, segments };
}

/** Segment index at distance s along the lap (0 <= s < lapLength). `hint` speeds up sequential lookups. */
export function segmentAt(cc: CompiledCourse, s: number, hint = 0): number {
  const n = cc.segments.length;
  for (let k = 0; k < n; k++) {
    const i = (hint + k) % n;
    const seg = cc.segments[i];
    if (s >= seg.start && s < seg.end) return i;
  }
  return n - 1;
}
