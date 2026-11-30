/** Lookup of machines and courses by id (pure). */
import { COURSES, TRAINING_CIRCUIT } from "./circuits/catalog";
import { customCourse } from "./custom/registry";
import type { Course } from "./circuits/course";
import { machineSpecFor } from "./machines/lineup";
import type { MachineSpec } from "./machines/types";
import { buildMachine } from "./parts/build";
import { fitEquipment } from "./parts/compat";
import type { Profile } from "./player/profile";

export function getMachine(id: string): MachineSpec {
  return machineSpecFor(id);
}

/** The player's machine with equipped parts applied. */
export function machineFor(p: Profile): MachineSpec {
  return buildMachine(getMachine(p.machineId), fitEquipment(p.parts?.equipped ?? {}, p.machineId, p.parts?.owned ?? {}).equipped);
}

export function getCourse(id: string): Course {
  return COURSES.find((c) => c.id === id) ?? customCourse(id)?.course ?? TRAINING_CIRCUIT;
}
