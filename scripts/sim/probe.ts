import { simulate } from "../../game/simulation/run";
import { MACHINE_001, MOTOR_SPEED } from "../../game/machines/catalog";
import { TRAINING_CIRCUIT } from "../../game/circuits/catalog";
const T0 = 0, MIN = 60000;
for (const [label, machine] of [["standard", MACHINE_001], ["speed", { ...MACHINE_001, motor: MOTOR_SPEED }]] as const) {
  const t = performance.now();
  const r = simulate({ machine, course: TRAINING_CIRCUIT, intervals: [{ kind: "study", start: T0, end: T0 + 120 * MIN }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false } });
  const firstFlat = r.samples.find((x) => x.mode === "stopped-empty");
  const s60 = r.samples[3600];
  console.log(label, JSON.stringify({ ms: Math.round(performance.now() - t), lap: +r.lapLength.toFixed(2), laps: r.laps, best: r.bestLapS?.toFixed(2), vmax: r.maxSpeed.toFixed(2), vavg: r.avgRunSpeed.toFixed(2), courseOuts: r.courseOuts, tempMax: r.motorTempMaxC.toFixed(1), flatAtMin: firstFlat ? (firstFlat.t / 60).toFixed(1) : null, at60: { soc: s60.soc.toFixed(2), I: s60.current.toFixed(2), mode: s60.mode } }));
}
