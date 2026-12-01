// Laps and distance per hour of study, per course, for the reference builds (lap prize balance).
//   npx tsx scripts/sim/lap-pay-probe.ts
import { COURSES } from "../../game/circuits/catalog";
import { courseGeometry } from "../../game/circuits/geometry";
import { MACHINE_001 } from "../../game/machines/catalog";
import { buildMachine } from "../../game/parts/build";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { simulate } from "../../game/simulation/run";
import { REFERENCE_BUILDS } from "../../game/custom/judge";
import { lapPrize } from "../../game/economy/coursePrize";

for (const c of COURSES) {
  const g = courseGeometry(c);
  const cells = REFERENCE_BUILDS.map((b) => {
    const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...b.parts });
    const r = simulate({ machine: m, course: c, intervals: [{ kind: "study", start: 0, end: 3_600_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: true }, recordSamples: false });
    return `${b.id}:${r.laps}周/${r.courseOuts}出 ${lapPrize(c, r.laps).coins}枚`;
  });
  console.log(`${c.id.padEnd(20)} ${g.lapLength.toFixed(1)}m  ${cells.join("  ")}`);
}
