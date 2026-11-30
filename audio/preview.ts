"use client";

import type { SimState } from "../game/simulation/run";
import type { Section } from "../game/circuits/geometry";
import type { Equipped } from "../game/parts/build";
import type { MachineSpec } from "../game/machines/types";
import { audioContext, masterBus } from "./context";
import { MachineAudio } from "./machineAudio";
import { soundProfile } from "./profiles";

let playing: { stop: () => void } | null = null;

/**
 * Short demo run for the shop: launch, top speed on a straight, a corner on the wall, a washboard,
 * then coast to a stop. ~3.5 s.
 */
export function previewMachineSound(machine: MachineSpec, equipped: Partial<Equipped>, topSpeed: number) {
  const ctx = audioContext();
  const out = masterBus();
  if (!ctx || !out) return;
  void ctx.resume();
  playing?.stop();
  const a = new MachineAudio(ctx, out, soundProfile(equipped), machine);
  const corner: Section = { start: 100, end: 200, kind: "corner" };
  const wash: Section = { start: 200, end: 300, kind: "wave", style: "washboard", wavelength: 0.12 };
  const t0 = performance.now();
  let raf = 0;
  const base: SimState = { clock: 0, mode: "run", lap: 0, s: 0, v: 0, soc: 1, tempC: 25, current: 0, distanceM: 0, bestLapS: null, lastLapS: null, courseOuts: 0, pitStops: 0 };
  const loop = () => {
    const t = (performance.now() - t0) / 1000;
    if (t > 4) {
      stop();
      return;
    }
    raf = requestAnimationFrame(loop);
    const accel = topSpeed * (1 - Math.exp(-t / 0.45));
    const v = t < 3 ? accel : Math.max(0, accel * (1 - (t - 3) * 1.2));
    const section = t > 1.3 && t < 2.1 ? corner : t > 2.3 && t < 2.9 ? wash : undefined;
    a.update({ state: { ...base, mode: "run", v, current: t < 3 ? 0.5 + 1.2 * Math.exp(-t / 0.4) : 0, s: section ? section.start + 1 : 0 }, section, near: 1 });
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    a.dispose();
    if (playing === handle) playing = null;
  };
  const handle = { stop };
  playing = handle;
  raf = requestAnimationFrame(loop);
}
