/** Lookup of machines and courses by id (pure). */
import { COURSES, TRAINING_CIRCUIT } from "./circuits/catalog";
import type { Course } from "./circuits/course";
import { MACHINE_001 } from "./machines/catalog";
import type { MachineSpec } from "./machines/types";

const MACHINES: Record<string, MachineSpec> = { [MACHINE_001.id]: MACHINE_001 };

export function getMachine(id: string): MachineSpec {
  return MACHINES[id] ?? MACHINE_001;
}

export function getCourse(id: string): Course {
  return COURSES.find((c) => c.id === id) ?? TRAINING_CIRCUIT;
}
