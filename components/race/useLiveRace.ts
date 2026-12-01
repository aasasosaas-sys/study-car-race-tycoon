"use client";

import { useCallback, useRef } from "react";
import { getCourse, machineFor, pitSetup, sessionProfile } from "@/game/catalog";
import type { Profile } from "@/game/player/profile";
import { createSimulator, feedLive, type SimState, type Simulator } from "@/game/simulation/run";
import { buildIntervals, type StudySessionLog } from "@/game/study/timer";
import { liveRun } from "@/cloud/live";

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
      const p = sessionProfile(profileRef.current, a);
      const machine = machineFor(p);
      simRef.current = {
        id: a.id,
        sim: createSimulator({
          machine,
          course: getCourse(p.courseId),
          ...pitSetup(p, machine, a.events[0].at),
          recordSamples: false,
        }),
      };
    }
    const sim = simRef.current.sim;
    // at most ~8 ms of simulation per call: catching up after a reload never freezes the screen
    feedLive(sim, buildIntervals(a, now), { maxMs: 8, now: () => performance.now() });
    const st = sim.state();
    liveRun.sessionId = a.id;
    liveRun.laps = st.lap;
    liveRun.courseId = profileRef.current.courseId;
    return st;
  }, []);

  return tick;
}
