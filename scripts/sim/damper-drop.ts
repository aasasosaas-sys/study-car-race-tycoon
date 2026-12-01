// Drop test: machine dropped flat from a height onto the start straight; prints bounce history.
// Run: npx tsx scripts/sim/damper-drop.ts
import { buildMachine } from "../../game/parts/build";
import { MACHINE_001 } from "../../game/machines/catalog";
import { COURSES } from "../../game/circuits/catalog";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { buildProfile } from "../../game/simulation/profile";
import { bodyParams, restBody, stepBody } from "../../game/simulation/body";

const prof = buildProfile(COURSES[0]);
const drop = Number(process.argv[2] ?? 0.03);
const pitch = Number(process.argv[3] ?? 0);
for (const d of ["damper-none", "damper-set", "damper-heavy", "damper-ball-link", "damper-side-ma"]) {
  const m = buildMachine(MACHINE_001, { ...STARTER_PARTS, damper: d });
  const bp = bodyParams(m);
  const b = restBody(prof, bp, 0.3, 0);
  b.Z += drop;
  b.th = pitch;
  b.vx = 0;
  b.frontOn = b.rearOn = false;
  const env = { driveForce: 0, kappa: 0, bank: 0, scrub: 0, cornerFactor: 1, rough: 0 };
  let landed = false, maxLift = 0, airAfter = 0, hits = 0, peakTh = 0;
  for (let i = 0; i < 600; i++) {
    stepBody(prof, bp, b, 0.001, env);
    hits += b.dHits; b.dHits = 0;
    if (b.frontOn || b.rearOn) landed = true;
    if (landed) {
      maxLift = Math.max(maxLift, b.lift);
      if (!b.frontOn && !b.rearOn) airAfter++;
      peakTh = Math.max(peakTh, Math.abs(b.th));
    }
  }
  console.log(`${d.padEnd(18)} rebound max ${(maxLift * 1000).toFixed(2)}mm  air ${airAfter}ms  hits ${hits}  peak pitch ${(peakTh * 57.3).toFixed(1)}°`);
}
