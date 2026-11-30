// New body-physics probe: per course and build — laps, course-outs by cause, best lap, top speed, and
// how long one simulated hour takes to compute.
//   npx tsx scripts/sim/physics-probe.ts [course-id]
import { COURSES } from "../../game/circuits/catalog";
import { MACHINE_001 } from "../../game/machines/catalog";
import { buildMachine } from "../../game/parts/build";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { simulate } from "../../game/simulation/run";
import { REFERENCE_BUILDS } from "../../game/custom/judge";

const only = process.argv[2] === "all" ? undefined : process.argv[2];
const minutes = Number(process.argv[3] ?? 5);
for (const c of COURSES.filter((x) => !only || x.id === only)) {
  console.log(`\n${c.id}`);
  for (const b of REFERENCE_BUILDS) {
    const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...b.parts });
    const t = performance.now();
    const r = simulate({ machine: m, course: c, intervals: [{ kind: "study", start: 0, end: minutes * 60_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
    const ms = performance.now() - t;
    console.log(
      `  ${b.label.padEnd(12)} laps ${String(r.laps).padStart(4)} outs ${String(r.courseOuts).padStart(4)} ${JSON.stringify(r.outReasons)} best ${r.bestLapS?.toFixed(2) ?? "-"} top ${r.maxSpeed.toFixed(2)} risk ${r.peakRisk.toFixed(2)}  (${((ms * 60) / minutes / 1000).toFixed(1)} s per sim-hour)`,
    );
  }
}
