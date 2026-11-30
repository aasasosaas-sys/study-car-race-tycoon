"use client";

import type { SimState } from "../game/simulation/run";
import type { Section } from "../game/circuits/geometry";
import type { Equipped } from "../game/parts/build";
import type { MachineSpec } from "../game/machines/types";
import { audioContext, masterBus } from "./context";
import { MachineAudio } from "./machineAudio";
import { soundProfile } from "./profiles";
import { loadManifest, SampleMachineAudio } from "./sampleEngine";

let playing: { stop: () => void } | null = null;

/**
 * Short demo run for the shop / settings: launch, top speed on a straight, a corner on the wall,
 * a washboard, then coast to a stop. ~4 s. Uses the sample sets when present, else the synthesizer.
 */
export function previewMachineSound(machine: MachineSpec, equipped: Partial<Equipped>, topSpeed: number) {
  const ctx = audioContext();
  const out = masterBus();
  if (!ctx || !out) return;
  void ctx.resume();
  playing?.stop();
  let stopped = false;
  let raf = 0;
  let engine: { update: (st: SimState, sec: Section | undefined) => void; dispose: () => void } | null = null;
  const handle = {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(raf);
      engine?.dispose();
      if (playing === handle) playing = null;
    },
  };
  playing = handle;

  void loadManifest().then(async (manifest) => {
    if (stopped) return;
    const profile = soundProfile(equipped);
    if (manifest) {
      const s = new SampleMachineAudio(ctx, out, manifest, profile, machine);
      s.setMachine(profile, machine, equipped);
      engine = { update: (st, sec) => s.update(st, sec, null), dispose: () => s.dispose() };
      await s.ready;
    } else {
      const a = new MachineAudio(ctx, out, profile, machine);
      engine = { update: (st, sec) => a.update({ state: st, section: sec, near: 1 }), dispose: () => a.dispose() };
    }
    if (stopped) return;
    const corner: Section = { start: 100, end: 200, kind: "corner" };
    const wash: Section = { start: 200, end: 300, kind: "wave", style: "washboard", wavelength: 0.12 };
    const base: SimState = { clock: 0, mode: "run", lap: 0, s: 0, v: 0, soc: 1, tempC: 25, current: 0, distanceM: 0, bestLapS: null, lastLapS: null, courseOuts: 0, pitStops: 0, lift: 0, pitchRel: 0, roll: 0, airborne: false, brakeOn: false, lastOut: null, car: 0, pitAction: null, spareSoc: [], idleSoc: null };
    const t0 = performance.now();
    const loop = () => {
      const t = (performance.now() - t0) / 1000;
      if (t > 4.2) {
        handle.stop();
        return;
      }
      raf = requestAnimationFrame(loop);
      const accel = topSpeed * (1 - Math.exp(-t / 0.45));
      const v = t < 3 ? accel : Math.max(0, accel * (1 - (t - 3) * 1.2));
      const section = t > 1.3 && t < 2.1 ? corner : t > 2.3 && t < 2.9 ? wash : undefined;
      engine?.update({ ...base, v, current: t < 3 ? 0.5 + 1.2 * Math.exp(-t / 0.4) : 0, s: section ? section.start + 1 : 0 }, section);
    };
    raf = requestAnimationFrame(loop);
  });
}
