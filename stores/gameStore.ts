"use client";

/**
 * Client game state: player profile + the active study session, persisted to IndexedDB.
 * All game rules live in /game (pure TS); this store only wires them to the UI.
 */
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { del, get, set } from "idb-keyval";
import { getCourse, machineFor } from "@/game/catalog";
import { buyFacility, buyMachine, buyPart, equipPart, openInventoryBox, selectMachine, type ShopResult } from "@/game/shop/actions";
import type { BoxId } from "@/game/economy/boxes";
import { migrateProfile, newProfile, type Profile, type SessionRecord } from "@/game/player/profile";
import { confirmSession } from "@/game/session/confirm";
import { selectCourse } from "@/game/circuits/unlock";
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
  buy: (partId: string) => string | null;
  equip: (partId: string) => string | null;
  buyFacility: (id: string) => string | null;
  buyMachine: (id: string) => string | null;
  selectMachine: (id: string) => string | null;
  selectCourse: (id: string) => string | null;
  openBox: (box: BoxId) => { label?: string; error?: string };
}

function newId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `s-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function lastType(log: StudySessionLog | null) {
  return log?.events[log.events.length - 1]?.type;
}

// shop actions return an error message (or null on success); the profile is replaced only on success
let applyShop: (r: ShopResult) => string | null = () => null;

export const useGame = create<GameState>()(
  persist(
    (setState, getState) => {
      applyShop = (r) => {
        if (!r.ok) return r.error;
        setState({ profile: r.profile });
        return null;
      };
      return {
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
        const out = confirmSession({ profile, log: active, now, machine: machineFor(profile), course: getCourse(profile.courseId) });
        setState({
          profile: out.profile,
          active: null,
          lastOutcome: out.record ? { record: out.record, unlockedLabels: out.unlockedLabels } : null,
        });
      },
      dismissOutcome: () => setState({ lastOutcome: null }),
      buy: (partId) => applyShop(buyPart(getState().profile, partId)),
      // parts are locked while a session is running (the live race and the final result must use the same machine)
      equip: (partId) => (getState().active ? "走行中はパーツを交換できません。勉強を終了してから交換してください" : applyShop(equipPart(getState().profile, partId))),
      buyFacility: (id) => applyShop(buyFacility(getState().profile, id)),
      buyMachine: (id) => applyShop(buyMachine(getState().profile, id)),
      selectMachine: (id) => (getState().active ? "走行中はマシンを変更できません" : applyShop(selectMachine(getState().profile, id))),
      selectCourse: (id) => {
        if (getState().active) return "走行中はコースを変更できません";
        const r = selectCourse(getState().profile, id);
        if (!r.ok) return r.error;
        setState({ profile: r.profile });
        return null;
      },
      openBox: (box) => {
        const r = openInventoryBox(getState().profile, box);
        if (!r.ok) return { error: r.error };
        setState({ profile: r.profile });
        return { label: r.label };
      },
      };
    },
    {
      name: "study-race-tycoon",
      version: 3,
      migrate: (persisted) => {
        const s = (persisted ?? {}) as { profile?: Partial<Profile> };
        return { ...s, profile: migrateProfile(s.profile ?? {}) } as never;
      },
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ profile: s.profile, active: s.active, lastOutcome: s.lastOutcome }),
      onRehydrateStorage: () => () => {
        useGame.setState({ hydrated: true });
      },
    },
  ),
);
