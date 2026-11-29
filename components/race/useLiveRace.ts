"use client";

import { useCallback, useRef } from "react";
import { getCourse, getMachine } from "@/game/catalog";
import { batteryAt, type Profile } from "@/game/player/profile";
import { createSimulator, feedLive, type SimState, type Simulator } from "@/game/simulation/run";
import { buildIntervals, type StudySessionLog } from "@/game/study/timer";

/**
 * Live, display-only race state for the active session. The authoritative result is
 * recomputed in confirmSession() when the session ends.
 */
export function useLiveRace(active: StudySessionLog | null, profile: Profile) {
  const simRef = useRef<{ id: string; sim: Simulator } | null>(null);
  const activeRef = useRef(active);
  const profileRef = useRef(profile);
  activeRef.current = active;
  profileRef.current = profile;

  const tick = useCallback((now: number): SimState | null => {
    const a = activeRef.current;
    if (!a) {
      simRef.current = null;
      return null;
    }
    if (!simRef.current || simRef.current.id !== a.id) {
      const p = profileRef.current;
      const machine = getMachine(p.machineId);
      simRef.current = {
        id: a.id,
        sim: createSimulator({
          machine,
          course: getCourse(p.courseId),
          battery: batteryAt(machine.battery, p, a.events[0].at),
          facilities: p.facilities,
          recordSamples: false,
        }),
      };
    }
    const sim = simRef.current.sim;
    feedLive(sim, buildIntervals(a, now));
    return sim.state();
  }, []);

  return tick;
}
