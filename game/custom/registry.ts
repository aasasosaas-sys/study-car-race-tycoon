/**
 * The player's custom content, made visible to the catalog lookups (machines by id, courses by id).
 * The game store calls `setCustomContent(profile)` whenever the profile changes; tests can call it
 * directly. Kept tiny on purpose: the data lives in the profile, this is only an index.
 */
import type { Course } from "../circuits/course";
import { NO_MODS, type CustomCourse, type CustomMachine, type MachineMods } from "./types";
import type { MachineWork } from "./machining";

let machines = new Map<string, CustomMachine>();
let mods: Record<string, MachineMods> = {};
let courses = new Map<string, CustomCourse>();
let work: Record<string, MachineWork> = {};

export function setCustomContent(p: { customMachines?: CustomMachine[]; machineMods?: Record<string, MachineMods>; customCourses?: CustomCourse[]; machineWork?: Record<string, MachineWork> }) {
  work = p.machineWork ?? {};
  machines = new Map((p.customMachines ?? []).map((m) => [m.id, m]));
  mods = p.machineMods ?? {};
  courses = new Map((p.customCourses ?? []).map((c) => [c.course.id, c]));
}

export function customMachine(id: string): CustomMachine | undefined {
  return machines.get(id);
}

export function machineMods(id: string): MachineMods {
  return { ...NO_MODS, ...(mods[id] ?? {}) };
}

export function machineWork(id: string): MachineWork | undefined {
  return work[id];
}

export function customCourse(id: string): CustomCourse | undefined {
  return courses.get(id);
}

export function customCourseList(): Course[] {
  return [...courses.values()].map((c) => c.course);
}
