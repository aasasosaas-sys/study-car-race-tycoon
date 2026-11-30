"use client";

import { useEffect, useRef } from "react";
import type { CourseGeometry, Section } from "../game/circuits/geometry";
import type { Equipped } from "../game/parts/build";
import type { MachineSpec } from "../game/machines/types";
import type { SimState } from "../game/simulation/run";
import { audioContext, masterBus } from "./context";
import { MachineAudio } from "./machineAudio";
import { loadManifest, SampleMachineAudio } from "./sampleEngine";
import { spatial } from "./spatial";
import { soundProfile } from "./profiles";

function sectionAt(sections: Section[], s: number) {
  return sections.find((x) => s >= x.start && s < x.end);
}

/** Drives the machine sound from the live race state (own animation-frame loop). */
export function useRaceAudio(opts: {
  enabled: boolean;
  getState: () => SimState | null;
  machine: MachineSpec;
  equipped: Partial<Equipped>;
  geometry: CourseGeometry;
  near: number;
}) {
  const ref = useRef(opts);
  ref.current = opts;
  const audio = useRef<MachineAudio | null>(null);
  const sampleRef = useRef<SampleMachineAudio | null>(null);

  useEffect(() => {
    if (!opts.enabled) return;
    const ctx = audioContext();
    const out = masterBus();
    if (!ctx || !out) return;
    let raf = 0;
    let stopped = false;
    let sample: SampleMachineAudio | null = null;
    let synth: MachineAudio | null = null;
    // recorded/generated sample sets when available (racing-game style), else the synthesizer
    void loadManifest().then((manifest) => {
      if (stopped) return;
      const o = ref.current;
      if (manifest) {
        sample = new SampleMachineAudio(ctx, out, manifest, soundProfile(o.equipped), o.machine);
        sample.setMachine(soundProfile(o.equipped), o.machine, o.equipped);
        sampleRef.current = sample;
      } else {
        synth = new MachineAudio(ctx, out, soundProfile(o.equipped), o.machine);
        audio.current = synth;
      }
      const loop = () => {
        raf = requestAnimationFrame(loop);
        const cur = ref.current;
        const st = cur.getState();
        if (!st || ctx.state !== "running") return;
        const section = sectionAt(cur.geometry.sections, st.s);
        if (sample) sample.update(st, section, spatial.fresh ? spatial : null);
        else synth?.update({ state: st, section, near: cur.near });
      };
      raf = requestAnimationFrame(loop);
    });
    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      sample?.dispose();
      synth?.dispose();
      audio.current = null;
      sampleRef.current = null;
    };
  }, [opts.enabled]);

  // new parts / machine → new voices without restarting
  const key = `${opts.machine.id}|${Object.values(opts.equipped).join(",")}|${opts.machine.gearRatio}|${opts.machine.tireRadius}`;
  useEffect(() => {
    const o = ref.current;
    audio.current?.setMachine(soundProfile(o.equipped), o.machine);
    sampleRef.current?.setMachine(soundProfile(o.equipped), o.machine, o.equipped);
  }, [key]);
}
