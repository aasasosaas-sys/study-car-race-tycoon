// Course balance check with the body physics: overlaps + judge (4 reference machines) per course.
//   npx tsx scripts/sim/course-check.ts [course-id|all]
import { COURSES } from "../../game/circuits/catalog";
import { courseGeometry } from "../../game/circuits/geometry";
import { findOverlaps } from "../../game/circuits/close";
import { judgeCourse } from "../../game/custom/judge";
import { MACHINE_001 } from "../../game/machines/catalog";
import { buildMachine } from "../../game/parts/build";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { simulate } from "../../game/simulation/run";
import { REFERENCE_BUILDS } from "../../game/custom/judge";

const only = process.argv[2] && process.argv[2] !== "all" ? process.argv[2] : undefined;
for (const c of COURSES.filter((x) => !only || x.id === only)) {
  const g = courseGeometry(c);
  const ov = findOverlaps(c.segments).length;
  const j = judgeCourse(c, 0);
  const reasons = REFERENCE_BUILDS.map((b) => {
    const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...b.parts });
    const r = simulate({ machine: m, course: c, intervals: [{ kind: "study", start: 0, end: 300_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
    return `${b.id}:${Math.round((1 - Math.min(1, r.courseOuts / Math.max(1, r.laps))) * 100)}% ${JSON.stringify(r.outReasons)}`;
  });
  const zMax = Math.max(...Array.from({ length: 300 }, (_, i) => g.poseAt((i / 300) * g.lapLength).z));
  console.log(`${c.id.padEnd(20)} ${(c.unlockHours ?? 0).toString().padStart(2)}h lap ${g.lapLength.toFixed(1)}m z≤${zMax.toFixed(2)} overlaps ${ov} closure ${(g.closureError * 1000).toFixed(1)}mm diff ${Math.round(j.difficulty * 100)}%`);
  console.log("    " + reasons.join("  "));
}
