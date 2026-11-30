// Dump plan-view points of a course (x, y, z every 2 cm) + overlap hits as JSON, for scripts/sim/plan-png.py.
//   npx tsx scripts/sim/plan-dump.ts <course-id> > out.json
import { COURSES } from "../../game/circuits/catalog";
import { courseGeometry } from "../../game/circuits/geometry";
import { findOverlaps } from "../../game/circuits/close";

const c = COURSES.find((x) => x.id === process.argv[2]);
if (!c) throw new Error("unknown course");
const g = courseGeometry(c);
const n = Math.ceil(g.lapLength / 0.02);
const pts = Array.from({ length: n }, (_, i) => {
  const p = g.poseAt((i / n) * g.lapLength);
  return [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)];
});
const hits = findOverlaps(c.segments).map((h) => {
  const p = g.poseAt(h.s1);
  return [+p.x.toFixed(2), +p.y.toFixed(2)];
});
console.log(JSON.stringify({ id: c.id, name: c.name, lap: g.lapLength, pts, hits }));
