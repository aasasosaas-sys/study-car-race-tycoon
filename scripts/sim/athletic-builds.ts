import { ATHLETIC_TOWER } from "../../game/circuits/catalog";
import { MACHINE_001 } from "../../game/machines/catalog";
import { buildMachine } from "../../game/parts/build";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { simulate } from "../../game/simulation/run";
const base = { plate: "plate-frp", roller: "roller-wide", bearing: "bearing-620" };
const tries: Record<string, Record<string, string>> = {
  "torque5 soft heavyD std": { ...base, motor: "motor-torque", gear: "gear-5.0", brake: "brake-soft", damper: "damper-heavy" },
  "torque5 none heavyD": { ...base, motor: "motor-torque", gear: "gear-5.0", brake: "brake-none", damper: "damper-heavy" },
  "torque5 soft ball sponge": { ...base, motor: "motor-torque", gear: "gear-5.0", brake: "brake-soft", damper: "damper-ball-link", tire: "tire-sponge" },
  "power4.2 soft ball sponge": { ...base, motor: "motor-power", gear: "gear-4.2", brake: "brake-soft", damper: "damper-ball-link", tire: "tire-sponge" },
  "power5 mid ball sponge": { ...base, motor: "motor-power", gear: "gear-5.0", brake: "brake-mid", damper: "damper-ball-link", tire: "tire-sponge" },
  "power5 soft ball sponge": { ...base, motor: "motor-power", gear: "gear-5.0", brake: "brake-soft", damper: "damper-ball-link", tire: "tire-sponge" },
  "torque5 carbon ball sponge": { ...base, motor: "motor-torque", gear: "gear-5.0", brake: "brake-carbon-stay", damper: "damper-ball-link", tire: "tire-sponge" },
};
for (const [k, eq] of Object.entries(tries)) {
  const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...eq });
  const r = simulate({ machine: m, course: ATHLETIC_TOWER, intervals: [{ kind: "study", start: 0, end: 600_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
  console.log(k.padEnd(28), "laps", r.laps, "outs", r.courseOuts, "best", r.bestLapS?.toFixed(2), "risk", r.peakRisk.toFixed(2), "max", r.maxSpeed.toFixed(2));
}