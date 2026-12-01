/**
 * Course geometry for rendering (pure math, no three.js).
 * Layout plane: x/y horizontal, z up. Start at the origin heading +x; corners turn left
 * for positive angles. Slopes change height along the segment, waves add humps, banked
 * corners roll the track.
 */
import { expandSegments, pieceLength, type Course, type Piece } from "./course";

export interface Pose {
  x: number;
  y: number;
  z: number;
  /** Heading in the horizontal plane [rad] */
  heading: number;
  /** Pitch [rad], positive = nose up */
  pitch: number;
  /** Roll [rad], positive = left side down (banked left-hand corner) */
  roll: number;
}

interface SegPose {
  start: number;
  length: number;
  pose: Pose;
  piece: Piece;
}

export interface Section {
  start: number;
  end: number;
  kind: Piece["kind"];
  style?: string;
  /** Gap in the track (jump): no road here */
  air?: boolean;
  rocking?: boolean;
  digital?: boolean;
  riseM?: number;
  /** Hump spacing of a wave/washboard [m] */
  wavelength?: number;
  launch?: boolean;
  bankDeg?: number;
  /** corner radius [m] */
  radius?: number;
}

export interface CourseGeometry {
  lapLength: number;
  poseAt(s: number): Pose;
  /** Distance between lap end and lap start (0 for a closed course) */
  closureError: number;
  /** Heading mismatch at the lap end [rad] (0 for a closed course) */
  headingError: number;
  sections: Section[];
}

const RAD = Math.PI / 180;
/** Roll ramps in/out over this distance at either end of a banked corner [m] */
const BANK_TRANSITION = 0.25;

function advance(p: Pose, piece: Piece, d: number): Pose {
  if (piece.kind === "corner") {
    const dir = Math.sign(piece.angleDeg) || 1;
    const dH = d * Math.cos(Math.atan2(piece.riseM, (piece.radius * Math.PI * Math.abs(piece.angleDeg)) / 180));
    const dTheta = (dH / piece.radius) * dir;
    const cx = p.x - Math.sin(p.heading) * piece.radius * dir;
    const cy = p.y + Math.cos(p.heading) * piece.radius * dir;
    const h = p.heading + dTheta;
    // climbing / descending corner (rolling rise / fall, coil): height grows with the arc
    const arc = (piece.radius * Math.PI * Math.abs(piece.angleDeg)) / 180;
    const frac = arc > 0 ? Math.min(1, (d * Math.cos(Math.atan2(piece.riseM, arc))) / arc) : 0;
    return { x: cx + Math.sin(h) * piece.radius * dir, y: cy - Math.cos(h) * piece.radius * dir, z: p.z + piece.riseM * frac, heading: h, pitch: Math.atan2(piece.riseM, arc), roll: 0 };
  }
  if (piece.kind === "wave") {
    const k = (2 * Math.PI) / piece.wavelength;
    return {
      x: p.x + Math.cos(p.heading) * d,
      y: p.y + Math.sin(p.heading) * d,
      // humps on top of the entry height (the entry pose is the segment start, so z is relative)
      z: p.z + (piece.amplitude * (1 - Math.cos(k * d))) / 2,
      heading: p.heading,
      pitch: Math.atan((piece.amplitude * k * Math.sin(k * d)) / 2),
      roll: 0,
    };
  }
  const grade = piece.kind === "slope" ? piece.gradeDeg * RAD : 0;
  return {
    x: p.x + Math.cos(p.heading) * Math.cos(grade) * d,
    y: p.y + Math.sin(p.heading) * Math.cos(grade) * d,
    z: p.z + Math.sin(grade) * d,
    heading: p.heading,
    pitch: grade,
    roll: 0,
  };
}

export function courseGeometry(course: Course): CourseGeometry {
  const pieces = expandSegments(course.segments);
  const segs: SegPose[] = [];
  const sections: Section[] = [];
  let pose: Pose = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0 };
  let at = 0;
  pieces.forEach((piece) => {
    const len = pieceLength(piece);
    // a wave's exit pose is computed relative to its entry, so keep the entry z (humps return to it)
    segs.push({ start: at, length: len, pose, piece });
    sections.push({
      start: at,
      end: at + len,
      kind: piece.kind,
      style: piece.kind === "wave" ? piece.style : undefined,
      wavelength: piece.kind === "wave" ? piece.wavelength : undefined,
      launch: piece.kind === "slope" || piece.kind === "straight" ? piece.launch : undefined,
      air: piece.kind === "straight" ? piece.air : undefined,
      rocking: piece.kind === "straight" ? piece.rocking : undefined,
      digital: piece.kind === "corner" ? piece.digital : undefined,
      riseM: piece.kind === "corner" ? piece.riseM : undefined,
      bankDeg: piece.kind === "corner" ? piece.bankDeg : undefined,
      radius: piece.kind === "corner" ? piece.radius : undefined,
    });
    const end = advance(pose, piece, len);
    pose = piece.kind === "wave" ? { ...end, z: pose.z, pitch: 0 } : end;
    at += len;
  });
  const lapLength = at;
  const closureError = Math.hypot(pose.x, pose.y, pose.z);
  const dh = pose.heading % (2 * Math.PI);
  const headingError = Math.min(Math.abs(dh), Math.abs(2 * Math.PI - Math.abs(dh)));
  return {
    lapLength,
    closureError,
    headingError,
    sections,
    poseAt(s: number) {
      const L = lapLength;
      const sm = ((s % L) + L) % L;
      let lo = 0;
      let hi = segs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (segs[mid].start <= sm) lo = mid;
        else hi = mid - 1;
      }
      const sp = segs[lo];
      const d = Math.min(sp.length, sm - sp.start);
      const out = advance(sp.pose, sp.piece, d);
      if (sp.piece.kind === "corner" && sp.piece.bankDeg) {
        const ramp = Math.min(1, d / BANK_TRANSITION, (sp.length - d) / BANK_TRANSITION);
        out.roll = sp.piece.bankDeg * RAD * Math.max(0, ramp) * (Math.sign(sp.piece.angleDeg) || 1);
      }
      return out;
    },
  };
}
