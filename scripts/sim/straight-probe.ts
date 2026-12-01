/** Straight-line top speed and acceleration of a few setups (shop numbers). npx tsx scripts/sim/straight-probe.ts */
import { buildMachine, straightTest } from "../../game/parts/build";
import { MACHINE_001 } from "../../game/machines/catalog";
import { STARTER_PARTS } from "../../game/parts/catalog";

const t0 = performance.now();
for (const [label, eq] of [
  ["初期", {}],
  ["パワーギア4.2", { gear: "gear-4.2" }],
  ["ハイスピード3.7", { gear: "gear-3.7" }],
  ["ハイパー", { motor: "motor-hyper" }],
  ["トルク", { motor: "motor-torque" }],
] as const) {
  const r = straightTest(buildMachine(MACHINE_001, { ...STARTER_PARTS, ...eq }, []));
  console.log(label, (r.topSpeed * 3.6).toFixed(1), "km/h", r.accel.toFixed(1), "m/s²");
}
console.log("ms", (performance.now() - t0).toFixed(0));
