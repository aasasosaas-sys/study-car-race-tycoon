import { LINEUP, machineSpecFor } from "../../game/machines/lineup";
import { buildMachine, benchMachine } from "../../game/parts/build";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { TRAINING_CIRCUIT } from "../../game/circuits/catalog";
for (const m of LINEUP) { const s = benchMachine(buildMachine(machineSpecFor(m.id), STARTER_PARTS), TRAINING_CIRCUIT); const f = benchMachine(buildMachine(machineSpecFor(m.id), { ...STARTER_PARTS, motor: "motor-speed", gear: "gear-3.5" }), TRAINING_CIRCUIT); console.log(m.id, m.name.padEnd(15), "starter", (s.topSpeed*3.6).toFixed(1), s.bestLapS?.toFixed(2), Math.round(s.batteryMinutes) + "m", "| speed+3.5", (f.topSpeed*3.6).toFixed(1), f.bestLapS?.toFixed(2) ?? "DNF", Math.round(f.batteryMinutes) + "m", "risk", f.cornerRisk.toFixed(2)); }
