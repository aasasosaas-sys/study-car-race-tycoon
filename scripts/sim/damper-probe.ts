// Mass damper probe: same fast build with different dampers on every course (10 min each).
// Run: npx tsx scripts/sim/damper-probe.ts
import { buildMachine } from "../../game/parts/build";
import { MACHINE_001 } from "../../game/machines/catalog";
import { COURSES } from "../../game/circuits/catalog";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { simulate } from "../../game/simulation/run";

const base = { motor: "motor-hyper", roller: "roller-wide", tire: "tire-low", plate: "plate-frp", brake: "brake-mid", bearing: "bearing-620" };
const dampers = ["damper-none", "damper-set", "damper-heavy", "damper-ball-link", "damper-side-ma", "damper-balance-weight"];
const only = process.argv[2];
for (const c of COURSES) {
  if (only && c.id !== only) continue;
  const row: string[] = [];
  for (const d of dampers) {
    const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...base, damper: d });
    const t = Date.now();
    const r = simulate({ machine: m, course: c, intervals: [{ kind: "study", start: 0, end: 600_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
    const reasons = Object.entries(r.outReasons ?? {}).map(([k, v]) => `${k[0]}${v}`).join("");
    row.push(`${d.replace("damper-", "").padEnd(14)} ${String(r.laps).padStart(4)}L ${String(r.courseOuts).padStart(3)}out ${reasons.padEnd(10)} ${Date.now() - t}ms`);
  }
  console.log(`\n${c.id}\n  ${row.join("\n  ")}`);
}
