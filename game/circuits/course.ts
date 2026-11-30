/** Course layout as a sequence of segments along the racing line (pure data + lookup). */

/**
 * Section types (modelled on the pieces used on real Mini 4WD tracks):
 * - straight (optionally `rocking`: wall bumps that jostle the machine) / slope
 * - corner: optionally banked (negative = reverse bank), climbing/descending (`riseM`: rolling
 *   rise / rolling fall, a 360° climbing corner is a coil), `digital` (built from short straights)
 * - wave: smooth humps (fast machines get airborne); `washboard` style = tiny bumps that rob speed
 * - bumps: a few big humps on one straight ("brun"): fast machines fly over them and must land
 *   before the straight runs out
 * - jump: ramp up, flight, landing ramp down; with `gap` the track is missing for that distance
 *   (too slow → falls into the gap, too fast → overshoots the landing)
 * - lanechange: the over-bridge of a crossover lane change (ramp up, bridge, ramp down)
 * Corners turn left for positive angles. Lengths are along the track [m].
 */
export type Segment =
  | { kind: "straight"; length: number; rocking?: boolean }
  | { kind: "corner"; radius: number; angleDeg: number; bankDeg?: number; riseM?: number; digital?: boolean }
  | { kind: "slope"; length: number; gradeDeg: number }
  | { kind: "wave"; length: number; /** peak height [m] */ amplitude: number; /** hump spacing [m]; length should be a multiple */ wavelength: number; style?: "wave" | "washboard" }
  | { kind: "bumps"; length: number; humps: number; height: number }
  | { kind: "jump"; rampLength: number; rampDeg: number; landLength: number; gap?: number }
  | { kind: "lanechange"; rampLength: number; rampDeg: number; bridgeLength: number };

export interface Course {
  id: string;
  name: string;
  /** One-line description for the course select screen */
  description?: string;
  /** Lifetime study hours needed to unlock (0 = from the start) */
  unlockHours?: number;
  /** Prize multiplier set by the course judge (player-made courses) */
  prizeMultiplier?: number;
  /** Made by the player */
  custom?: boolean;
  segments: Segment[];
}

/** Primitive piece after expanding composite sections (jump, lane change). */
export type Piece =
  | { kind: "straight"; length: number; rocking?: boolean; air?: boolean; launch?: boolean }
  | { kind: "corner"; radius: number; angleDeg: number; bankDeg: number; riseM: number; digital: boolean }
  | { kind: "slope"; length: number; gradeDeg: number; launch?: boolean }
  | { kind: "wave"; length: number; amplitude: number; wavelength: number; style: "wave" | "washboard" | "bumps" };

export interface CompiledSegment {
  start: number;
  end: number;
  /** Corner radius [m] or Infinity for straights/slopes */
  radius: number;
  /** Grade [rad], positive = uphill */
  grade: number;
  /** Bank angle [rad] (corners; negative = reverse bank) */
  bank: number;
  /** Peak vertical curvature of a wave section [1/m] (0 elsewhere, also 0 for washboards and bumps) */
  waveKappa: number;
  /** Roughness (washboard bumps, rocking walls, digital-curve joints): robs speed, never throws the machine off */
  scrub: number;
  /** The machine takes off on entering this segment with this launch angle [rad] (jumps, bumps) */
  launch: number | null;
  /** Horizontal length available for landing [m] */
  landZone: number;
  /** Minimum flight distance [m] (a gap in the track) */
  minFlight: number;
  /** Corner limit multiplier (digital curves are rougher than smooth curves) */
  cornerFactor: number;
  /** Change of grade at the start of this segment [rad] (+ = the track bends upward: low parts may scrape) */
  kink: number;
  /** Steep drop off a crest: the machine flies off the edge and must land on this slope [m of run] (0 = none) */
  dropRun: number;
}

export interface CompiledCourse {
  id: string;
  lapLength: number;
  segments: CompiledSegment[];
}

const RAD = Math.PI / 180;

export function expandSegments(segs: Segment[]): Piece[] {
  const out: Piece[] = [];
  for (const s of segs) {
    switch (s.kind) {
      case "corner":
        out.push({ kind: "corner", radius: s.radius, angleDeg: s.angleDeg, bankDeg: s.bankDeg ?? 0, riseM: s.riseM ?? 0, digital: !!s.digital });
        break;
      case "wave":
        out.push({ kind: "wave", length: s.length, amplitude: s.amplitude, wavelength: s.wavelength, style: s.style ?? "wave" });
        break;
      case "bumps":
        out.push({ kind: "wave", length: s.length, amplitude: s.height, wavelength: s.length / s.humps, style: "bumps" });
        break;
      case "jump": {
        const h = s.rampLength * Math.sin(s.rampDeg * RAD);
        out.push({ kind: "slope", length: s.rampLength, gradeDeg: s.rampDeg });
        if (s.gap) out.push({ kind: "straight", length: s.gap, air: true, launch: true });
        out.push({ kind: "slope", length: s.landLength, gradeDeg: -Math.asin(Math.min(1, h / s.landLength)) / RAD, launch: !s.gap });
        break;
      }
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
  if (p.kind === "corner") {
    const arc = (p.radius * Math.PI * Math.abs(p.angleDeg)) / 180;
    return Math.hypot(arc, p.riseM);
  }
  return p.length;
}

/** Horizontal (plan view) length of a straight-ish piece */
export function pieceRun(p: Piece): number {
  if (p.kind === "slope") return p.length * Math.cos(p.gradeDeg * RAD);
  if (p.kind === "corner") return (p.radius * Math.PI * Math.abs(p.angleDeg)) / 180;
  return p.length;
}

/** Horizontal run of a sequence of segments (straight-ish ones; corners count their arc). */
export function runOf(segs: Segment[]): number {
  return expandSegments(segs).reduce((a, p) => a + pieceRun(p), 0);
}

export function segmentLength(s: Segment): number {
  return expandSegments([s]).reduce((a, p) => a + pieceLength(p), 0);
}

export function compileCourse(c: Course): CompiledCourse {
  let at = 0;
  const pieces = expandSegments(c.segments);
  const segments = pieces.map((p, i) => {
    const len = pieceLength(p);
    const seg: CompiledSegment = {
      start: at,
      end: at + len,
      radius: p.kind === "corner" ? p.radius : Infinity,
      grade: p.kind === "slope" ? p.gradeDeg * RAD : p.kind === "corner" && p.riseM ? Math.atan2(p.riseM, pieceRun(p)) : 0,
      bank: p.kind === "corner" ? p.bankDeg * RAD : 0,
      waveKappa: p.kind === "wave" && p.style === "wave" ? (p.amplitude / 2) * ((2 * Math.PI) / p.wavelength) ** 2 : 0,
      scrub:
        p.kind === "wave" && p.style === "washboard"
          ? p.amplitude / p.wavelength
          : p.kind === "straight" && p.rocking
            ? 0.08
            : p.kind === "corner" && p.digital
              ? 0.05
              : 0,
      launch: null,
      landZone: 0,
      minFlight: 0,
      cornerFactor: p.kind === "corner" && p.digital ? 0.88 : 1,
      kink: 0,
      dropRun: 0,
    };
    const prev = pieces[i - 1];
    const prevGrade = prev ? (prev.kind === "slope" ? prev.gradeDeg * RAD : prev.kind === "corner" && prev.riseM ? Math.atan2(prev.riseM, pieceRun(prev)) : 0) : 0;
    seg.kink = seg.grade - prevGrade;
    // a steep down-slope right after a crest (not a jump landing): a fast machine leaves the track at the edge
    if (p.kind === "slope" && !p.launch && p.gradeDeg <= -20 && seg.kink <= -20 * RAD) {
      // it may land anywhere on the slope or on the straights / slopes that follow, up to the next corner
      let run = 0;
      for (let j = i; j < pieces.length && pieces[j].kind !== "corner" && pieces[j].kind !== "wave"; j++) run += pieceRun(pieces[j]);
      seg.dropRun = run;
    }
    if (p.kind === "slope" && p.launch) {
      seg.launch = prev && prev.kind === "slope" ? prev.gradeDeg * RAD : 0;
      seg.landZone = pieceRun(p);
    }
    if (p.kind === "straight" && p.air) {
      // gap jump: take off at the end of the ramp, must clear the gap and land on the down ramp
      const land = pieces[i + 1];
      seg.launch = prev && prev.kind === "slope" ? prev.gradeDeg * RAD : 0;
      seg.minFlight = p.length;
      seg.landZone = p.length + (land ? pieceRun(land) : 0);
    }
    if (p.kind === "wave" && p.style === "bumps") {
      // the first hump throws the machine; it may fly over the rest and land on the straight after
      seg.launch = Math.atan((p.amplitude / 2) * ((2 * Math.PI) / p.wavelength));
      const next = pieces[i + 1];
      seg.landZone = p.length + (next && next.kind === "straight" && !next.air ? next.length : 0);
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
