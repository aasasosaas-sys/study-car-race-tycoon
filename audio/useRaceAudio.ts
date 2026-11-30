"use client";

import { useEffect, useRef } from "react";
import type { CourseGeometry, Section } from "../game/circuits/geometry";
import type { Equipped } from "../game/parts/build";
import type { MachineSpec } from "../game/machines/types";
import type { SimState } from "../game/simulation/run";
import { audioContext, masterBus } from "./context";
import { MachineAudio } from "./machineAudio";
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

  useEffect(() => {
    if (!opts.enabled) return;
    const ctx = audioContext();
    const out = masterBus();
    if (!ctx || !out) return;
    const o = ref.current;
    const a = new MachineAudio(ctx, out, soundProfile(o.equipped), o.machine);
    audio.current = a;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cur = ref.current;
      const st = cur.getState();
      if (!st || ctx.state !== "running") return;
      a.update({ state: st, section: sectionAt(cur.geometry.sections, st.s), near: cur.near });
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      a.dispose();
      audio.current = null;
    };
  }, [opts.enabled]);

  // new parts / machine → new voices without restarting
  const key = `${opts.machine.id}|${Object.values(opts.equipped).join(",")}|${opts.machine.gearRatio}|${opts.machine.tireRadius}`;
  useEffect(() => {
    const o = ref.current;
    audio.current?.setMachine(soundProfile(o.equipped), o.machine);
  }, [key]);
}
