/** Course layout as a sequence of segments along the racing line (pure data + lookup). */

export type Segment =
  | { kind: "straight"; length: number }
  | { kind: "corner"; radius: number; angleDeg: number }
  | { kind: "slope"; length: number; gradeDeg: number };

export interface Course {
  id: string;
  name: string;
  segments: Segment[];
}

export interface CompiledSegment {
  start: number;
  end: number;
  /** Corner radius [m] or Infinity for straights/slopes */
  radius: number;
  /** Grade [rad], positive = uphill */
  grade: number;
}

export interface CompiledCourse {
  id: string;
  lapLength: number;
  segments: CompiledSegment[];
}

export function segmentLength(s: Segment): number {
  return s.kind === "corner" ? (s.radius * Math.PI * Math.abs(s.angleDeg)) / 180 : s.length;
}

export function compileCourse(c: Course): CompiledCourse {
  let at = 0;
  const segments = c.segments.map((s) => {
    const len = segmentLength(s);
    const seg: CompiledSegment = {
      start: at,
      end: at + len,
      radius: s.kind === "corner" ? s.radius : Infinity,
      grade: s.kind === "slope" ? (s.gradeDeg * Math.PI) / 180 : 0,
    };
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
