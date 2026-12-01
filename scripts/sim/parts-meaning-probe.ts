// Parts meaning probe: what tyres / rollers / plates change, course by course (10 min each).
// Run: npx tsx scripts/sim/parts-meaning-probe.ts [courseId]
import { buildMachine } from "../../game/parts/build";
import { MACHINE_001 } from "../../game/machines/catalog";
import { COURSES } from "../../game/circuits/catalog";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { simulate } from "../../game/simulation/run";

const fast = { motor: "motor-hyper", gear: "gear-3.7", roller: "roller-wide", plate: "plate-frp", bearing: "bearing-620", brake: "brake-mid", damper: "damper-set" };
const builds: Record<string, Record<string, string>> = {
  starter: {},
  "starter+hard": { tire: "tire-hard" },
  "starter+sponge": { tire: "tire-sponge" },
  fast: fast,
  "fast+lf-tyre": { ...fast, tire: "tire-lf-low26" },
  "fast+sponge": { ...fast, tire: "tire-reston-blue" },
  "fast+carbon": { ...fast, plate: "plate-carbon" },
  "fast+2stage": { ...fast, roller: "roller-lf-double-19" },
  "fast+rubber": { ...fast, roller: "roller-double-alu-rubber" },
  "fast+angle": { ...fast, plate: "plate-roller-angle" },
  "fast+stabi": { ...fast, plate: "plate-tube-stabi" },
};
const only = process.argv[2];
for (const c of COURSES) {
  if (only && c.id !== only) continue;
  const out: string[] = [];
  for (const [k, v] of Object.entries(builds)) {
    const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...v });
    const r = simulate({ machine: m, course: c, intervals: [{ kind: "study", start: 0, end: 600_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
    const reasons = Object.entries(r.outReasons ?? {}).map(([a, n]) => `${a[0]}${n}`).join("");
    out.push(`${k.padEnd(15)} ${String(r.laps).padStart(4)}L ${String(r.courseOuts).padStart(3)}out ${reasons.padEnd(10)} best ${r.bestLapS?.toFixed(2)}`);
  }
  console.log(`\n${c.id}\n  ${out.join("\n  ")}`);
}
