import { compileCourse } from "../../game/circuits/course";
import { EIGER_CLIMB, GRAND_FINALE } from "../../game/circuits/catalog";
import { MACHINE_001 } from "../../game/machines/catalog";
import { sectionLimit, gapMinSpeed } from "../../game/simulation/run";
for (const c of [EIGER_CLIMB, GRAND_FINALE]) {
  const cc = compileCourse(c);
  console.log(c.id);
  cc.segments.forEach((s, i) => {
    const lim = sectionLimit(MACHINE_001, s);
    if (isFinite(lim) || s.minFlight) console.log(i, s.start.toFixed(2), "lim", lim.toFixed(2), "grade", (s.grade * 180 / Math.PI).toFixed(0), "bank", (s.bank * 180 / Math.PI).toFixed(0), s.minFlight ? "gapMin " + gapMinSpeed(s.launch!, s.minFlight).toFixed(2) : "");
  });
}