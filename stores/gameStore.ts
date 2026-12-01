"use client";

/**
 * Client game state: player profile + the active study session, persisted to IndexedDB.
 * All game rules live in /game (pure TS); this store only wires them to the UI.
 */
import { create } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import { del, get, set } from "idb-keyval";
import { getCourse, sessionMachines } from "@/game/catalog";
import { COURSES } from "@/game/circuits/catalog";
import { addTimeAttack } from "@/game/timeattack/records";
import type { TaResult } from "@/game/timeattack/run";
import { buyCharger, buyFacility, buyMachine, selectCharger, setRelayMachine, buyPart, equipPart, openInventoryBox, selectMachine, type ShopResult } from "@/game/shop/actions";
import type { BoxId, BoxReward } from "@/game/economy/boxes";
import { migrateProfile, newProfile, type Profile, type SessionRecord } from "@/game/player/profile";
import { confirmSession } from "@/game/session/confirm";
import { correctRecord, trimLog } from "@/game/session/correct";
import { selectCourse } from "@/game/circuits/unlock";
import { buyMod, createCustomMachine, deleteCustomCourse, saveCustomCourse, setLook, undoWork, workBatch, workOnMachine } from "@/game/custom/actions";
import type { WorkOp } from "@/game/custom/machining";
import { setCustomContent } from "@/game/custom/registry";
import { doResearch } from "@/game/research/tree";
import { exchangeMachine, exchangeMedals } from "@/game/shop/medals";
import type { Segment } from "@/game/circuits/course";
import type { Chassis } from "@/game/machines/lineup";
import type { MOD_LIMITS } from "@/game/custom/types";
import { DEFAULT_POMODORO, type PomodoroConfig, type StudySessionLog, type TimerMode } from "@/game/study/timer";

// the store is also imported while pre-rendering on the server (the tab bar in the root layout): no IndexedDB there
const hasIdb = () => typeof indexedDB !== "undefined";
const idbStorage: StateStorage = {
  getItem: async (name) => (hasIdb() ? ((await get<string>(name)) ?? null) : null),
  setItem: async (name, value) => {
    if (hasIdb()) await set(name, value);
  },
  removeItem: async (name) => {
    if (hasIdb()) await del(name);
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
  /** end the session; `studyMs`: the real study time if the timer was left running (only shorter) */
  end: (studyMs?: number) => void;
  /** shorten a past record's study time (takes back what the extra time earned); returns a message */
  correctRecord: (id: string, studyMs: number) => string;
  dismissOutcome: () => void;
  buy: (partId: string) => string | null;
  equip: (partId: string) => string | null;
  buyFacility: (id: string) => string | null;
  buyCharger: (id: string) => string | null;
  selectCharger: (id: string) => string | null;
  setRelayMachine: (id: string) => string | null;
  buyMachine: (id: string) => string | null;
  selectMachine: (id: string) => string | null;
  selectCourse: (id: string) => string | null;
  /** a lap battle's course: playable even before it is unlocked by study time */
  selectBattleCourse: (id: string) => string | null;
  /** keep a time-attack run in the records (returns whether it is a new best) */
  recordTimeAttack: (courseId: string, r: TaResult, machineId: string, courseName?: string) => boolean;
  openBox: (box: BoxId) => { label?: string; error?: string; reward?: BoxReward };
  saveCourse: (args: { id?: string; name: string; layout: Segment[]; autoClose: boolean }) => string | null;
  deleteCourse: (id: string) => string | null;
  buyMod: (machineId: string, mod: keyof typeof MOD_LIMITS, level: number) => string | null;
  setLook: (machineId: string, look: { paint?: string | null; nickname?: string }) => string | null;
  createMachine: (args: { name: string; baseModel: string; chassis: Chassis; maxTireMm: 26 | 28 | 31; paint?: string }) => string | null;
  work: (machineId: string, op: WorkOp) => string | null;
  undoWork: (machineId: string, count?: number) => string | null;
  workBatch: (machineId: string, ops: WorkOp[]) => string | null;
  research: (id: string) => string | null;
  exchangeMedals: (itemId: string) => { label?: string; error?: string };
  exchangeMachine: (id: string) => { label?: string; error?: string };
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
        const p = getState().profile;
        setState({
          active: { id: newId(), mode, pomodoro: mode === "pomodoro" ? pomodoro : undefined, events: [{ type: "start", at: Date.now() }], research: [...(p.research ?? [])], equipped: { ...p.parts.equipped } },
          lastOutcome: null,
        });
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
      end: (studyMs) => {
        const { active: running, profile } = getState();
        if (!running) return;
        const now = Date.now();
        const active = studyMs !== undefined ? trimLog(running, studyMs, now) : running;
        const { machine, changes } = sessionMachines(profile, active);
        const out = confirmSession({ profile, log: active, now, machine, changes, course: getCourse(profile.courseId) });
        setState({
          profile: out.profile,
          active: null,
          lastOutcome: out.record ? { record: out.record, unlockedLabels: out.unlockedLabels } : null,
        });
      },
      correctRecord: (id, studyMs) => {
        const r = correctRecord(getState().profile, id, studyMs);
        if (!r.ok) return r.error;
        setState({ profile: r.profile });
        const bits = [`コイン −${r.coinsBack}`];
        if (r.researchBack > 0) bits.push(`研究pt −${(r.researchBack / 10).toFixed(1)}`);
        if (r.revoked.length) bits.push(`${r.revoked.join("・")}を返却`);
        let msg = `直しました（${bits.join("、")}）`;
        if (r.alreadyUsed.length) msg += `。${r.alreadyUsed.join("・")}は使用済みのためそのままです`;
        return msg;
      },
      dismissOutcome: () => setState({ lastOutcome: null }),
      buy: (partId) => applyShop(buyPart(getState().profile, partId)),
      // parts can be swapped while a session runs: the swap is logged with its time, so the live race and the
      // final result both switch to the new parts from that moment (game/catalog.ts sessionMachines)
      equip: (partId) => {
        const before = getState().profile.parts.equipped;
        const msg = applyShop(equipPart(getState().profile, partId));
        const a = getState().active;
        const after = getState().profile.parts.equipped;
        if (a && JSON.stringify(before) !== JSON.stringify(after)) {
          setState({ active: { ...a, equipped: a.equipped ?? { ...before }, partChanges: [...(a.partChanges ?? []), { at: Date.now(), equipped: { ...after } }] } });
        }
        return msg;
      },
      buyFacility: (id) => applyShop(buyFacility(getState().profile, id)),
      // the pit setup is fixed for a running session (live view and final result must match)
      buyCharger: (id) => (getState().active ? "走行中は充電台を変更できません" : applyShop(buyCharger(getState().profile, id))),
      selectCharger: (id) => (getState().active ? "走行中は充電台を変更できません" : applyShop(selectCharger(getState().profile, id))),
      setRelayMachine: (id) => (getState().active ? "走行中は変更できません" : applyShop(setRelayMachine(getState().profile, id))),
      buyMachine: (id) => applyShop(buyMachine(getState().profile, id)),
      selectMachine: (id) => (getState().active ? "走行中はマシンを変更できません" : applyShop(selectMachine(getState().profile, id))),
      saveCourse: (args) => applyShop(saveCustomCourse(getState().profile, { ...args, now: Date.now() })),
      deleteCourse: (id) => (getState().active && getState().profile.courseId === id ? "走行中のコースは消せません" : applyShop(deleteCustomCourse(getState().profile, id))),
      buyMod: (machineId, mod, level) => (getState().active && getState().profile.machineId === machineId ? "走行中のマシンは改造できません" : applyShop(buyMod(getState().profile, machineId, mod, level))),
      setLook: (machineId, look) => applyShop(setLook(getState().profile, machineId, look)),
      createMachine: (args) => applyShop(createCustomMachine(getState().profile, { ...args, now: Date.now() })),
      work: (machineId, op) => (getState().active && getState().profile.machineId === machineId ? "走行中のマシンは加工できません" : applyShop(workOnMachine(getState().profile, machineId, op))),
      workBatch: (machineId, ops) => (getState().active && getState().profile.machineId === machineId ? "走行中のマシンは加工できません" : applyShop(workBatch(getState().profile, machineId, ops))),
      undoWork: (machineId, count) => (getState().active && getState().profile.machineId === machineId ? "走行中のマシンは加工できません" : applyShop(undoWork(getState().profile, machineId, count))),
      selectCourse: (id) => {
        if (getState().active) return "走行中はコースを変更できません";
        const r = selectCourse(getState().profile, id);
        if (!r.ok) return r.error;
        setState({ profile: r.profile });
        return null;
      },
      recordTimeAttack: (courseId, r, machineId, courseName) => {
        const out = addTimeAttack(getState().profile, courseId, r, machineId, Date.now(), courseName);
        setState({ profile: out.profile });
        return out.newBest;
      },
      selectBattleCourse: (id) => {
        if (getState().active) return "走行中はコースを変更できません";
        if (!COURSES.some((c) => c.id === id)) return "そのコースはありません";
        setState({ profile: { ...getState().profile, courseId: id } });
        return null;
      },
      // research changes the machine: locked while a session runs (live race and result must match)
      // research can be done while studying: the running session keeps the research it started with
      // (snapshotted here for sessions started before snapshots existed), so the live race and the result still match
      research: (id) => {
        const a = getState().active;
        if (a && !a.research) setState({ active: { ...a, research: [...(getState().profile.research ?? [])] } });
        return applyShop(doResearch(getState().profile, id));
      },
      exchangeMedals: (itemId) => {
        const r = exchangeMedals(getState().profile, itemId);
        if (!r.ok) return { error: r.error };
        setState({ profile: r.profile });
        return { label: r.label };
      },
      exchangeMachine: (id) => {
        const r = exchangeMachine(getState().profile, id);
        if (!r.ok) return { error: r.error };
        setState({ profile: r.profile });
        return { label: r.label };
      },
      openBox: (box) => {
        const r = openInventoryBox(getState().profile, box);
        if (!r.ok) return { error: r.error };
        setState({ profile: r.profile });
        return { label: r.label, reward: r.reward };
      },
      };
    },
    {
      name: "study-race-tycoon",
      version: 8,
      migrate: (persisted) => {
        const s = (persisted ?? {}) as { profile?: Partial<Profile> };
        return { ...s, profile: migrateProfile(s.profile ?? {}) } as never;
      },
      storage: createJSONStorage(() => idbStorage),
      partialize: (s) => ({ profile: s.profile, active: s.active, lastOutcome: s.lastOutcome }),
      onRehydrateStorage: () => () => {
        setCustomContent(useGame.getState().profile);
        useGame.setState({ hydrated: true });
      },
    },
  ),
);

// keep the custom-content index (custom machines / courses / body mods) in sync with the profile
useGame.subscribe((s, prev) => {
  if (s.profile !== prev.profile) setCustomContent(s.profile);
});

// dev only: lets a developer poke the store from the browser console (never in a production build)
if (process.env.NODE_ENV === "development" && typeof window !== "undefined") (window as unknown as { __game?: typeof useGame }).__game = useGame;
