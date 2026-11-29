import { buildMachine, benchMachine } from "../../game/parts/build";
import { MACHINE_001 } from "../../game/machines/catalog";
import { TRAINING_CIRCUIT } from "../../game/circuits/catalog";
import { STARTER_PARTS } from "../../game/parts/catalog";
const combos: Record<string, Record<string, string>> = {
  starter: {}, speed: { motor: "motor-speed" }, "speed+3.5": { motor: "motor-speed", gear: "gear-3.5" }, "speed+3.5+bearing": { motor: "motor-speed", gear: "gear-3.5", roller: "roller-bearing" },
  torque: { motor: "motor-torque" }, hyper: { motor: "motor-hyper" }, "hyper+wide+low": { motor: "motor-hyper", roller: "roller-wide", tire: "tire-low" }, "hyper+wide+low+power": { motor: "motor-hyper", roller: "roller-wide", tire: "tire-low", battery: "battery-nimh-power" },
};
for (const [k, v] of Object.entries(combos)) { const b = benchMachine(buildMachine(MACHINE_001, { ...STARTER_PARTS, ...v }), TRAINING_CIRCUIT); console.log(k.padEnd(24), "top", b.topSpeed.toFixed(2), "lap", b.bestLapS?.toFixed(2), "batt", b.batteryMinutes.toFixed(0) + "min", "risk", b.cornerRisk.toFixed(2)); }
