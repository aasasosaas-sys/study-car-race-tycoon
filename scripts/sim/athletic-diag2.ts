import { ATHLETIC_TOWER } from "../../game/circuits/catalog";
import { compileCourse, segmentAt } from "../../game/circuits/course";
import { MACHINE_001 } from "../../game/machines/catalog";
import { buildMachine } from "../../game/parts/build";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { createSimulator } from "../../game/simulation/run";
const cc = compileCourse(ATHLETIC_TOWER);
for (const [k, eq] of Object.entries({
  starter: {},
  "torque5 soft ball sponge": { plate: "plate-frp", roller: "roller-wide", bearing: "bearing-620", motor: "motor-torque", gear: "gear-5.0", brake: "brake-soft", damper: "damper-ball-link", tire: "tire-sponge" },
})) {
  const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...eq });
  const sim = createSimulator({ machine: m, course: ATHLETIC_TOWER, battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
  const where: Record<number, number> = {};
  let outs = 0, lastS = 0, lastV = 0;
  for (let t = 0; t < 300_000; t += 20) {
    sim.advance("study", t, t + 20);
    const st = sim.state();
    if (st.courseOuts > outs) { const i = segmentAt(cc, lastS); where[i] = (where[i] ?? 0) + 1; outs = st.courseOuts; }
    if (st.mode === "run") { lastS = st.s; lastV = st.v; }
  }
  console.log(k, "outs by segment:", JSON.stringify(where));
}
cc.segments.forEach((s, i) => console.log(i, s.start.toFixed(2), "grade", (s.grade * 180 / Math.PI).toFixed(0), "r", s.radius === Infinity ? "-" : s.radius, "drop", s.dropRun.toFixed(2), "kink", (s.kink * 180 / Math.PI).toFixed(0)));