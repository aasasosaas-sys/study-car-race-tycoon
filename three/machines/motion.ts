/**
 * Moving parts of a machine model, driven by the simulation state:
 *  - wheels/tyres turn with the ground speed (ω = v / r)
 *  - the spur gear sits on the rear axle (same ω), the pinion turns with the motor (ω × gear ratio, opposite way)
 *  - guide rollers spin while they run along the wall in corners
 *  - mass dampers ride on their bolts: the height the physics simulates for each weight (game/simulation/body.ts);
 *    without it (ghost replays) a spring–damper kicked by landings and bumps
 *  - fast parts are shown the way a camera sees them: a part never turns more per frame than a fraction of
 *    the gap between its teeth/spokes, else it would strobe (stand still or run backwards); at speed the
 *    turning is capped and reads as a fast forward spin
 *  - sliding dampers shift sideways when the machine is pushed into the wall
 * Each part turns about its thinnest local axis (found from its geometry), so it works for every model.
 */
import * as THREE from "three";

interface Spinner {
  o: THREE.Object3D;
  axis: THREE.Vector3;
}

function thinAxis(o: THREE.Object3D): THREE.Vector3 {
  const box = new THREE.Box3();
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.computeBoundingBox();
    const b = m.geometry.boundingBox!.clone();
    if (c !== o) b.applyMatrix4(c.matrix);
    box.union(b);
  });
  const s = box.getSize(new THREE.Vector3());
  if (s.x <= s.y && s.x <= s.z) return new THREE.Vector3(1, 0, 0);
  if (s.y <= s.z) return new THREE.Vector3(0, 1, 0);
  return new THREE.Vector3(0, 0, 1);
}

export interface MachineMotion {
  /** advance by dt with ground speed v [m/s] */
  step(dt: number, s: { v: number; gearRatio: number; tireRadius: number; cornering: number; airborne: boolean; lift: number; damperLift?: number[] }): void;
}

export function machineMotion(scene: THREE.Object3D): MachineMotion {
  const wheels: Spinner[] = [];
  const rollers: Spinner[] = [];
  let pinion: Spinner | null = null;
  let spur: Spinner | null = null;
  const dampers: { o: THREE.Object3D; y0: number; unit: number }[] = [];
  const sliders: { o: THREE.Object3D; z0: number; side: number }[] = [];
  scene.traverse((o) => {
    if (/^(Wheel|Tire)_(FL|FR|RL|RR)$/.test(o.name)) wheels.push({ o, axis: thinAxis(o) });
    else if (/^Roller_(FL|FR|RL|RR)_(lower|upper)$/.test(o.name)) rollers.push({ o, axis: thinAxis(o) });
    else if (o.name === "Gear_Pinion") pinion = { o, axis: thinAxis(o) };
    else if (o.name === "Gear_Spur") spur = { o, axis: thinAxis(o) };
    else if (o.name.startsWith("MassDamper")) dampers.push({ o, y0: o.position.y, unit: Number(o.name.split("_")[1]) || 0 });
    else if (o.name.startsWith("SlideDamper")) sliders.push({ o, z0: o.position.z, side: o.name.endsWith("L") ? 1 : -1 });
  });
  // damper spring state (vertical offset [m] and its velocity)
  let dz = 0;
  let dv = 0;
  let wasAir = false;
  let prevLift = 0;
  let liftVel = 0;
  let slide = 0;
  return {
    step(dt, s) {
      if (dt <= 0) return;
      const wheelW = s.v / Math.max(0.005, s.tireRadius);
      // per-frame turn, capped below the strobe limit (spokes ~6 → 1 rad apart, spur ~60 teeth, pinion 8 teeth)
      const turn = (w: number, cap: number) => Math.max(-cap, Math.min(cap, w * dt));
      for (const w of wheels) w.o.rotateOnAxis(w.axis, -turn(wheelW, 0.4));
      if (spur) spur.o.rotateOnAxis(spur.axis, -turn(wheelW, 0.045));
      if (pinion) pinion.o.rotateOnAxis(pinion.axis, turn(wheelW * s.gearRatio, 0.3));
      // rollers only turn while touching the wall (corners); radius ~6.5 mm
      const rollW = (Math.abs(s.cornering) > 0 ? s.v : 0) / 0.0065;
      for (const r of rollers) r.o.rotateOnAxis(r.axis, turn(rollW, 0.35) * Math.sign(s.cornering || 1));
      if (s.damperLift) {
        for (const d of dampers) d.o.position.y = d.y0 + (s.damperLift[d.unit] ?? 0);
      }
      // mass dampers: landing kicks them down, bumps shake them
      const lv = (s.lift - prevLift) / dt;
      liftVel += (lv - liftVel) * Math.min(1, dt * 30);
      prevLift = s.lift;
      if (wasAir && !s.airborne) dv -= Math.min(0.6, Math.abs(liftVel) * 0.6 + 0.15);
      wasAir = s.airborne;
      const K = 900;
      const C = 18;
      dv += (-K * dz - C * dv) * dt;
      if (s.airborne) dv += 2.5 * dt; // float up a little in the air
      dz = THREE.MathUtils.clamp(dz + dv * dt, -0.003, 0.003);
      if (!s.damperLift) for (const d of dampers) d.o.position.y = d.y0 + Math.min(0.0025, Math.abs(dz));
      // sliding dampers move toward the outside of the corner
      slide += (THREE.MathUtils.clamp(s.cornering * s.v * 0.0012, -0.003, 0.003) - slide) * Math.min(1, dt * 12);
      for (const sl of sliders) sl.o.position.z = sl.z0 + slide;
    },
  };
}
