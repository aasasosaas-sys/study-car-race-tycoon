/** Lookup of machines and courses by id (pure). */
import type { Equipped } from "./parts/build";
import { COURSES, TRAINING_CIRCUIT } from "./circuits/catalog";
import { customCourse } from "./custom/registry";
import type { Course } from "./circuits/course";
import { machineSpecFor } from "./machines/lineup";
import type { MachineSpec } from "./machines/types";
import { buildMachine } from "./parts/build";
import { fitEquipment } from "./parts/compat";
import { batteryAt, pitAt, type Profile } from "./player/profile";
import { activeCharger } from "./pit/chargers";
import type { SimSetup } from "./simulation/run";
import { teamBonus } from "./research/tree";

export function getMachine(id: string): MachineSpec {
  return machineSpecFor(id);
}

/** The player's machine with equipped parts applied. */
export function machineFor(p: Profile): MachineSpec {
  return buildMachine(getMachine(p.machineId), fitEquipment(p.parts?.equipped ?? {}, p.machineId, p.parts?.owned ?? {}).equipped, p.research);
}

/** The profile as a running session sees it (the research of its start; later research counts next time). */
export function sessionProfile<P extends Profile>(p: P, log: { research?: string[] } | null | undefined): P {
  return log?.research ? { ...p, research: log.research } : p;
}

/** The profile as it was when the session started: its research and its parts (parts may be swapped while running). */
export function sessionStartProfile<P extends Profile>(p: P, log: { research?: string[]; equipped?: Record<string, string> } | null | undefined): P {
  const q = sessionProfile(p, log);
  return log?.equipped ? { ...q, parts: { ...q.parts, equipped: log.equipped as Equipped } } : q;
}

/**
 * The machine a session starts with and the swaps made while it ran (each from its time on). Used by both the
 * live race and the confirmation, so they match.
 */
export function sessionMachines(p: Profile, log: { research?: string[]; equipped?: Record<string, string>; partChanges?: { at: number; equipped: Record<string, string> }[] }): { machine: MachineSpec; changes: { at: number; machine: MachineSpec }[] } {
  const start = sessionStartProfile(p, log);
  return {
    machine: machineFor(start),
    changes: (log.partChanges ?? []).map((c) => ({ at: c.at, machine: machineFor({ ...start, parts: { ...start.parts, equipped: c.equipped as Equipped } }) })),
  };
}

export function getCourse(id: string): Course {
  return COURSES.find((c) => c.id === id) ?? customCourse(id)?.course ?? TRAINING_CIRCUIT;
}

/** The relay machine of a 2台交代ステーション (null when not set up / not owned / same as the main one). */
export function relayMachineFor(p: Profile): MachineSpec | null {
  const id = p.pit?.relayMachineId;
  if (!activeCharger(p.facilities).twin || !id || id === p.machineId || !p.machinesOwned.includes(id)) return null;
  return buildMachine(getMachine(id), fitEquipment(p.parts?.equipped ?? {}, id, p.parts?.owned ?? {}).equipped, p.research);
}

/** Battery, charger, spare packs and relay machine for a session starting at `at` (live view and confirmation). */
export function pitSetup(p: Profile, machine: MachineSpec, at: number): Pick<SimSetup, "battery" | "facilities" | "spares" | "relay" | "chargeBoost"> {
  const relay = relayMachineFor(p);
  const { spares, relayBattery } = pitAt(machine.battery, relay?.battery ?? null, p, at);
  return {
    battery: batteryAt(machine.battery, p, at),
    facilities: p.facilities,
    spares,
    relay: relay ? { machine: relay, battery: relayBattery } : undefined,
    chargeBoost: teamBonus(p.research).pitCharge,
  };
}
