import { ATHLETIC_TOWER, EIGER_CLIMB } from "../../game/circuits/catalog";
import { compileCourse } from "../../game/circuits/course";
import { MACHINE_001 } from "../../game/machines/catalog";
import { buildMachine } from "../../game/parts/build";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { totalMass } from "../../game/machines/types";
import { motorOutput } from "../../game/physics/powertrain";
import { dropSpeedLimit, scrapeAt, sectionLimit } from "../../game/simulation/run";
const builds: Record<string, Record<string, string>> = {
  starter: {},
  "torque+5.0": { motor: "motor-torque", gear: "gear-5.0" },
  "power+4.2": { motor: "motor-power", gear: "gear-4.2", brake: "brake-soft", damper: "damper-light" },
};
for (const [k, eq] of Object.entries(builds)) {
  const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, ...eq });
  const mass = totalMass(m);
  const out = motorOutput(m.motor, m.battery, { soc: 0.9, wear: 0 }, 0, 25);
  const stallForce = (out.torque * m.gearRatio * m.drivetrainEfficiency) / m.tireRadius;
  const need40 = mass * 9.81 * (Math.sin(40 * Math.PI / 180) + m.rollingResistance * Math.cos(40 * Math.PI / 180));
  console.log(k, "stallForce", stallForce.toFixed(2), "need@40deg", need40.toFixed(2), "mass", mass.toFixed(3));
  for (const c of [ATHLETIC_TOWER, EIGER_CLIMB]) {
    const cc = compileCourse(c);
    cc.segments.forEach((s, i) => {
      if (s.dropRun) console.log("  ", c.id, i, "drop limit", dropSpeedLimit(m, s.grade, s.dropRun).toFixed(2));
      if (s.kink > 0.3) console.log("  ", c.id, i, "kink", (s.kink * 180 / Math.PI).toFixed(0), "scrape", scrapeAt(m, s.kink).toFixed(2));
    });
  }
}