// Course balance probe: closure of every course + bench of a few builds on each.
// Run: npx tsx scripts/sim/course-probe.ts  (or via vitest-node)
import { buildMachine, benchMachine } from "../../game/parts/build";
import { MACHINE_001 } from "../../game/machines/catalog";
import { COURSES } from "../../game/circuits/catalog";
import { courseGeometry } from "../../game/circuits/geometry";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { simulate } from "../../game/simulation/run";

const combos: Record<string, Record<string, string>> = {
  starter: {},
  "speed+3.5+bearing": { motor: "motor-speed", gear: "gear-3.5", roller: "roller-bearing" },
  "hyper+wide+low": { motor: "motor-hyper", roller: "roller-wide", tire: "tire-low", plate: "plate-frp" },
  "hyper+brake+damper": { motor: "motor-hyper", roller: "roller-wide", tire: "tire-low", plate: "plate-frp", brake: "brake-mid", damper: "damper-heavy", bearing: "bearing-620" },
  "torque+5.0+brake": { motor: "motor-torque", gear: "gear-5.0", tire: "tire-large", brake: "brake-mid", damper: "damper-heavy", plate: "plate-frp", roller: "roller-wide", bearing: "bearing-620" },
  "power+brake-hard": { motor: "motor-power", gear: "gear-3.7", roller: "roller-alu-ring", plate: "plate-carbon", brake: "brake-hard", damper: "damper-ball-link", bearing: "bearing-850", tire: "tire-sponge" },
};
for (const c of COURSES) {
  const g = courseGeometry(c);
  console.log(`\n${c.id}  lap ${g.lapLength.toFixed(2)}m  closure ${(g.closureError * 1000).toFixed(3)}mm  heading ${g.headingError.toExponential(1)}`);
  for (const [k, v] of Object.entries(combos)) {
    const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...v });
    const b = benchMachine(m, c);
    const r = simulate({ machine: m, course: c, intervals: [{ kind: "study", start: 0, end: 600_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
    console.log(`  ${k.padEnd(20)} top ${b.topSpeed.toFixed(2)} lap ${b.bestLapS?.toFixed(2)} risk ${b.cornerRisk.toFixed(2)}  10min: ${r.laps} laps, ${r.courseOuts} outs`);
  }
}
