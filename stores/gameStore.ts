"use client";

/**
 * Client game state: player profile + the active study session, persisted to IndexedDB.
 * All game rules live in /game (pure TS); this store only wires them to the UI.
 */
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { del, get, set } from "idb-keyval";
import { getCourse, getMachine } from "@/game/catalog";
import { newProfile, type Profile, type SessionRecord } from "@/game/player/profile";
import { confirmSession } from "@/game/session/confirm";
import { DEFAULT_POMODORO, type PomodoroConfig, type StudySessionLog, type TimerMode } from "@/game/study/timer";

const idbStorage: StateStorage = {
  getItem: async (name) => (await get<string>(name)) ?? null,
  setItem: async (name, value) => {
    await set(name, value);
  },
  removeItem: async (name) => {
    await del(name);
  },
};

export interface SessionOutcome {
  record: SessionRecord;
  unlockedLabels: string[];
}

interface GameState {
  hydrated: boolean;
  profile: Profile;
  active: StudySessionLog | null;
  lastOutcome: SessionOutcome | null;
  start: (mode: TimerMode, pomodoro?: PomodoroConfig) => void;
  pause: () => void;
  resume: () => void;
  end: () => void;
  dismissOutcome: () => void;
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function lastType(log: StudySessionLog | null) {
  return log?.events[log.events.length - 1]?.type;
}

export const useGame = create<GameState>()(
  persist(
    (setState, getState) => ({
      hydrated: false,
      profile: newProfile(),
      active: null,
      lastOutcome: null,
      start: (mode, pomodoro = DEFAULT_POMODORO) => {
        if (getState().active) return;
        setState({ active: { id: newId(), mode, pomodoro: mode === "pomodoro" ? pomodoro : undefined, events: [{ type: "start", at: Date.now() }] }, lastOutcome: null });
      },
      pause: () => {
        const a = getState().active;
        const t = lastType(a);
        if (!a || t === "pause" || t === "end") return;
        setState({ active: { ...a, events: [...a.events, { type: "pause", at: Date.now() }] } });
      },
      resume: () => {
        const a = getState().active;
        if (!a) return;
        const t = lastType(a);
        // resume is also used to leave a pomodoro auto break (last event is start/resume then)
        if (t === "end") return;
        if (t !== "pause" && a.mode !== "pomodoro") return;
        setState({ active: { ...a, events: [...a.events, { type: "resume", at: Date.now() }] } });
      },
      end: () => {
        const { active, profile } = getState();
        if (!active) return;
        const now = Date.now();
        const out = confirmSession({ profile, log: active, now, machine: getMachine(profile.machineId), course: getCourse(profile.courseId) });
        setState({
          profile: out.profile,
          active: null,
          lastOutcome: out.record ? { record: out.record, unlockedLabels: out.unlockedLabels } : null,
        });
      },
      dismissOutcome: () => setState({ lastOutcome: null }),
    }),
    {
      name: "study-race-tycoon",
      version: 1,
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ profile: s.profile, active: s.active, lastOutcome: s.lastOutcome }),
      onRehydrateStorage: () => () => {
        useGame.setState({ hydrated: true });
      },
    },
  ),
);
