/** Actions on player-made content (pure: return a new profile or an error). */
import type { Course, Segment } from "../circuits/course";
import type { Chassis } from "../machines/lineup";
import { LINEUP } from "../machines/lineup";
import type { Profile } from "../player/profile";
import { fitEquipment } from "../parts/compat";
import { setCustomContent } from "./registry";
import { addOp, type WorkOp } from "./machining";
import { assembleCourse, judgeCourse } from "./judge";
import { CUSTOM_MACHINE_PRICE, MOD_LIMITS, MOD_PRICE, NO_MODS, type CustomCourse, type JudgeResult, type MachineMods } from "./types";

export type CustomResult = { ok: true; profile: Profile } | { ok: false; error: string };

const MAX_CUSTOM_COURSES = 30;
const MAX_CUSTOM_MACHINES = 12;

/** Assemble + judge a layout without saving (for the builder's "test run" button). */
export function previewCourse(id: string, name: string, layout: Segment[], autoClose: boolean, now: number): { course: Course; judge: JudgeResult; error: string | null } {
  const { segments, error } = assembleCourse(id, name, layout, autoClose);
  const course: Course = { id, name, segments, custom: true, unlockHours: 0 };
  const judge = judgeCourse(course, now);
  if (error) judge.warnings.unshift(`自動でつなげませんでした: ${error}`);
  return { course: { ...course, prizeMultiplier: judge.multiplier, description: describe(judge) }, judge, error };
}

function describe(j: JudgeResult) {
  return `自作コース・審査 難易度 ${Math.round(j.difficulty * 100)}%${j.verified ? "" : "（完走未確認）"}`;
}

/**
 * Save (or overwrite) a custom course. Always allowed, even when no reference machine can finish it
 * or it has warnings — the judge result travels with it and sets the prize.
 */
export function saveCustomCourse(p: Profile, args: { id?: string; name: string; layout: Segment[]; autoClose: boolean; now: number }): CustomResult {
  if (!args.layout.length) return { ok: false, error: "区間を1つ以上置いてください" };
  const id = args.id ?? `custom-${args.now.toString(36)}`;
  const exists = p.customCourses.some((c) => c.course.id === id);
  if (!exists && p.customCourses.length >= MAX_CUSTOM_COURSES) return { ok: false, error: `自作コースは${MAX_CUSTOM_COURSES}個までです` };
  const name = args.name.trim() || "自作コース";
  const { course, judge } = previewCourse(id, name, args.layout, args.autoClose, args.now);
  const entry: CustomCourse = { course, layout: args.layout, autoClose: args.autoClose, createdAt: exists ? (p.customCourses.find((c) => c.course.id === id)?.createdAt ?? args.now) : args.now, judge };
  const customCourses = exists ? p.customCourses.map((c) => (c.course.id === id ? entry : c)) : [...p.customCourses, entry];
  return withRegistry({ ...p, customCourses });
}

export function deleteCustomCourse(p: Profile, id: string): CustomResult {
  if (!p.customCourses.some((c) => c.course.id === id)) return { ok: false, error: "そのコースはありません" };
  return withRegistry({ ...p, customCourses: p.customCourses.filter((c) => c.course.id !== id), courseId: p.courseId === id ? "training-circuit" : p.courseId });
}

function mods(p: Profile, id: string): MachineMods {
  return { ...NO_MODS, ...(p.machineMods[id] ?? {}) };
}

export function buyMod(p: Profile, machineId: string, mod: keyof typeof MOD_LIMITS, level: number): CustomResult {
  if (!p.machinesOwned.includes(machineId)) return { ok: false, error: "持っていないマシンです" };
  const cur = mods(p, machineId);
  const target = Math.max(0, Math.min(MOD_LIMITS[mod], Math.round(level)));
  if (target === cur[mod]) return { ok: true, profile: p };
  // going up costs per level; going back down is free (parts are put back)
  const cost = target > cur[mod] ? (target - cur[mod]) * MOD_PRICE[mod] : 0;
  if (p.wallet.coins < cost) return { ok: false, error: "コインが足りません" };
  return withRegistry({ ...p, wallet: { ...p.wallet, coins: p.wallet.coins - cost }, machineMods: { ...p.machineMods, [machineId]: { ...cur, [mod]: target } } });
}

export function setLook(p: Profile, machineId: string, look: { paint?: string | null; nickname?: string }): CustomResult {
  if (!p.machinesOwned.includes(machineId)) return { ok: false, error: "持っていないマシンです" };
  const cur = mods(p, machineId);
  const next: MachineMods = { ...cur };
  if (look.paint !== undefined) {
    if (look.paint !== null && !/^#[0-9a-fA-F]{6}$/.test(look.paint)) return { ok: false, error: "色の指定が正しくありません" };
    next.paint = look.paint ?? undefined;
  }
  if (look.nickname !== undefined) next.nickname = look.nickname.trim().slice(0, 20) || undefined;
  return withRegistry({ ...p, machineMods: { ...p.machineMods, [machineId]: next } });
}

export function createCustomMachine(p: Profile, args: { name: string; baseModel: string; chassis: Chassis; maxTireMm: 26 | 28 | 31; paint?: string; now: number }): CustomResult {
  if (p.customMachines.length >= MAX_CUSTOM_MACHINES) return { ok: false, error: `自作カーは${MAX_CUSTOM_MACHINES}台までです` };
  if (!LINEUP.some((m) => m.id === args.baseModel)) return { ok: false, error: "ボディを選んでください" };
  if (p.wallet.coins < CUSTOM_MACHINE_PRICE) return { ok: false, error: "コインが足りません" };
  const id = `custom-car-${args.now.toString(36)}`;
  const car = { id, name: args.name.trim().slice(0, 20) || "自作カー", baseModel: args.baseModel, chassis: args.chassis, maxTireMm: args.maxTireMm, createdAt: args.now };
  const next: Profile = {
    ...p,
    wallet: { ...p.wallet, coins: p.wallet.coins - CUSTOM_MACHINE_PRICE },
    customMachines: [...p.customMachines, car],
    machinesOwned: [...p.machinesOwned, id],
    machineMods: args.paint ? { ...p.machineMods, [id]: { ...NO_MODS, paint: args.paint } } : p.machineMods,
  };
  return withRegistry(next);
}

/** Hands-on body work: add one operation (drill / sand / paint). Machines cannot be worked on while racing (checked by the store). */
export function workOnMachine(p: Profile, machineId: string, op: WorkOp): CustomResult {
  if (!p.machinesOwned.includes(machineId)) return { ok: false, error: "持っていないマシンです" };
  const r = addOp(p.machineWork[machineId], op);
  if (!r.ok) return r;
  return withRegistry({ ...p, machineWork: { ...p.machineWork, [machineId]: r.work } });
}

/** Several operations at once (one stroke of the sander / spray / pen). */
export function workBatch(p: Profile, machineId: string, ops: WorkOp[]): CustomResult {
  let cur = p;
  for (const op of ops) {
    const r = workOnMachine(cur, machineId, op);
    if (!r.ok) return cur === p ? r : { ok: true, profile: cur };
    cur = r.profile;
  }
  return { ok: true, profile: cur };
}

/** Undo the last `count` operations (a fresh body shell for `count = Infinity`). */
export function undoWork(p: Profile, machineId: string, count = 1): CustomResult {
  const ops = p.machineWork[machineId]?.ops ?? [];
  if (!ops.length) return { ok: false, error: "元に戻す加工がありません" };
  const left = ops.slice(0, Math.max(0, ops.length - count));
  return withRegistry({ ...p, machineWork: { ...p.machineWork, [machineId]: { ops: left } } });
}

/** Keep the lookup index in sync and the equipment valid (e.g. after creating a double-shaft car). */
function withRegistry(p: Profile): CustomResult {
  setCustomContent(p);
  const { equipped } = fitEquipment(p.parts.equipped, p.machineId, p.parts.owned);
  return { ok: true, profile: { ...p, parts: { ...p.parts, equipped } } };
}
