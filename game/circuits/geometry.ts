/**
 * Course geometry for rendering (pure math, no three.js).
 * Layout plane: x/y horizontal, z up. Start at the origin heading +x; corners turn left
 * for positive angles. Slopes change height along the segment.
 */
import { compileCourse, segmentLength, type Course } from "./course";

export interface Pose {
  x: number;
  y: number;
  z: number;
  /** Heading in the horizontal plane [rad] */
  heading: number;
  /** Pitch [rad], positive = nose up */
  pitch: number;
}

interface SegPose {
  start: number;
  length: number;
  pose: Pose;
  seg: Course["segments"][number];
}

export interface CourseGeometry {
  lapLength: number;
  poseAt(s: number): Pose;
  /** Distance between lap end and lap start (0 for a closed course) */
  closureError: number;
}

function advance(p: Pose, seg: Course["segments"][number], d: number): Pose {
  if (seg.kind === "corner") {
    const dir = Math.sign(seg.angleDeg) || 1;
    const dTheta = (d / seg.radius) * dir;
    const cx = p.x - Math.sin(p.heading) * seg.radius * dir;
    const cy = p.y + Math.cos(p.heading) * seg.radius * dir;
    const h = p.heading + dTheta;
    return { x: cx + Math.sin(h) * seg.radius * dir, y: cy - Math.cos(h) * seg.radius * dir, z: p.z, heading: h, pitch: 0 };
  }
  const grade = seg.kind === "slope" ? (seg.gradeDeg * Math.PI) / 180 : 0;
  return {
    x: p.x + Math.cos(p.heading) * Math.cos(grade) * d,
    y: p.y + Math.sin(p.heading) * Math.cos(grade) * d,
    z: p.z + Math.sin(grade) * d,
    heading: p.heading,
    pitch: grade,
  };
}

export function courseGeometry(course: Course): CourseGeometry {
  const cc = compileCourse(course);
  const segs: SegPose[] = [];
  let pose: Pose = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
  let at = 0;
  for (const seg of course.segments) {
    const len = segmentLength(seg);
    segs.push({ start: at, length: len, pose, seg });
    pose = advance(pose, seg, len);
    at += len;
  }
  const closureError = Math.hypot(pose.x, pose.y, pose.z);
  return {
    lapLength: cc.lapLength,
    closureError,
    poseAt(s: number) {
      const L = cc.lapLength;
      const sm = ((s % L) + L) % L;
      let lo = 0;
      let hi = segs.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (segs[mid].start <= sm) lo = mid;
        else hi = mid - 1;
      }
      const sp = segs[lo];
      return advance(sp.pose, sp.seg, Math.min(sp.length, sm - sp.start));
    },
  };
}
