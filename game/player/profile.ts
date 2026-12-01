/** Player profile (pure data) and helpers. Persisted on the client for now; server later. */
import { STARTING_BALANCE } from "../config/economy";
import type { Wallet } from "../economy/rewards";
import type { BatterySpec, BatteryState } from "../machines/types";
import { activeCharger, newPitState, sparesFor, type ChargerId, type Facilities, type PitState } from "../pit/chargers";
import { stepBattery } from "../physics/powertrain";
import { FREE_PARTS, STARTER_PARTS } from "../parts/catalog";
import { fitEquipment } from "../parts/compat";
import type { CustomCourse, CustomMachine, MachineMods } from "../custom/types";
import type { MachineWork } from "../custom/machining";
import type { Equipped } from "../parts/build";

export const PROFILE_VERSION = 8;

export interface SessionRecord {
  id: string;
  startedAt: number;
  endedAt: number;
  studyMs: number;
  breakMs: number;
  laps: number;
  bestLapS: number | null;
  distanceM: number;
  courseOuts: number;
  pitStops: number;
  /** total coins earned (study reward + course prize) */
  coins: number;
  /** guaranteed study reward part */
  studyCoins?: number;
  /** lap prize part (laps run × coins per lap of the course) */
  prizeCoins?: number;
  prizeMultiplier?: number;
  /** old sessions (before the per-lap prize): share of clean laps */
  cleanRatio?: number;
  /** laps paid by the lap prize, and coins per lap */
  prizeLaps?: number;
  coinsPerLap?: number;
  courseId?: string;
  researchTenths: number;
  unlocked: string[];
  simVersion: number;
  /** the study time before the player corrected it (game/session/correct.ts) */
  correctedFromMs?: number;
}

export interface Profile {
  version: number;
  wallet: Wallet;
  lifetimeStudyMs: number;
  day: { key: string; studyMs: number; claimed: string[] };
  lifetimeClaimed: string[];
  confirmedSessionIds: string[];
  machineId: string;
  courseId: string;
  battery: BatteryState;
  /** When `battery` was last updated (for charging while the app is closed) */
  batteryUpdatedAt: number | null;
  facilities: Facilities;
  inventory: Record<string, number>;
  history: SessionRecord[];
  parts: { owned: Record<string, number>; equipped: Equipped };
  machinesOwned: string[];
  /** Seed counter for reward boxes (deterministic, server-reproducible) */
  rngCounter: number;
  /** v5: player-made courses, machines and body mods */
  customCourses: CustomCourse[];
  customMachines: CustomMachine[];
  machineMods: Record<string, MachineMods>;
  /** v6: hands-on body work (drill / sand / paint operations) per machine */
  machineWork: Record<string, MachineWork>;
  /** v7: pit chargers owned, spare packs and the relay machine */
  pit: PitState;
  /** v8: completed research (game/research/tree.ts) */
  research: string[];
  /** time-attack records per course (independent of studying; game/timeattack/records.ts) */
  timeAttack?: Record<string, import("../timeattack/records").TaRecord>;
}

export function newProfile(): Profile {
  return {
    version: PROFILE_VERSION,
    wallet: { coins: STARTING_BALANCE.coins, researchTenths: STARTING_BALANCE.research * 10, medals: STARTING_BALANCE.medals },
    lifetimeStudyMs: 0,
    day: { key: "", studyMs: 0, claimed: [] },
    lifetimeClaimed: [],
    confirmedSessionIds: [],
    machineId: "machine-001",
    courseId: "training-circuit",
    battery: { soc: 1, wear: 0 },
    batteryUpdatedAt: null,
    facilities: { charger: "charger-basic" },
    inventory: {},
    history: [],
    parts: { owned: Object.fromEntries(FREE_PARTS.map((id) => [id, 1])), equipped: { ...STARTER_PARTS } },
    rngCounter: Math.floor(Math.random() * 2 ** 31),
    machinesOwned: ["machine-001"],
    customCourses: [],
    customMachines: [],
    machineMods: {},
    machineWork: {},
    pit: newPitState(),
    research: [],
  };
}

/** Fill fields added in later versions (older saves keep their progress). */
export function migrateProfile(p: Partial<Profile>): Profile {
  const base = newProfile();
  const owned = { ...base.parts.owned, ...(p.parts?.owned ?? {}) };
  const machineId = p.machineId ?? base.machineId;
  // v4: new part categories get their starter parts; anything not fitting the chassis is swapped
  const { equipped } = fitEquipment({ ...base.parts.equipped, ...(p.parts?.equipped ?? {}) }, machineId, owned);
  // v6: the numeric body mods (lighten / lowdown / aero) became hands-on machining → refund them
  let refund = 0;
  const machineMods: Record<string, MachineMods> = {};
  for (const [id, m] of Object.entries(p.machineMods ?? {})) {
    refund += (m.lighten ?? 0) * 800 + (m.lowdown ?? 0) * 1000 + (m.aero ?? 0) * 1200;
    machineMods[id] = { ...m, lighten: 0, lowdown: 0, aero: 0 };
  }
  const wallet = p.wallet ? { ...p.wallet, coins: p.wallet.coins + refund } : base.wallet;
  return {
    ...base,
    ...p,
    wallet,
    machineMods,
    machineWork: p.machineWork ?? {},
    research: p.research ?? [],
    ...migratePit(p),
    parts: { owned, equipped },
    rngCounter: p.rngCounter ?? base.rngCounter,
    machinesOwned: Array.from(new Set([...(p.machinesOwned ?? []), "machine-001", p.machineId ?? "machine-001"])),
    version: PROFILE_VERSION,
  };
}

/** v7: the single automatic pit charger became one of several chargers. */
function migratePit(p: Partial<Profile>): { facilities: Facilities; pit: PitState } {
  const pit: PitState = { ...newPitState(), ...(p.pit ?? {}) };
  const legacyAuto = !!p.facilities?.autoPitCharger;
  if (legacyAuto && !pit.owned.includes("charger-auto")) pit.owned = [...pit.owned, "charger-auto"];
  if (!pit.owned.includes("charger-basic")) pit.owned = ["charger-basic", ...pit.owned];
  const charger: ChargerId = p.facilities?.charger ?? (legacyAuto ? "charger-auto" : "charger-basic");
  pit.spares = sparesFor(activeCharger({ charger }), pit.spares);
  return { facilities: { charger }, pit };
}

/** The charger keeps charging every pack while the app is closed (main, spares, relay machine). */
export function batteryAt(spec: BatterySpec, p: Profile, at: number): BatteryState {
  if (p.batteryUpdatedAt === null || at <= p.batteryUpdatedAt) return p.battery;
  const dt = (at - p.batteryUpdatedAt) / 1000;
  return stepBattery(spec, p.battery, -activeCharger(p.facilities).amps, dt);
}

export function pitAt(spec: BatterySpec, relaySpec: BatterySpec | null, p: Profile, at: number): { spares: BatteryState[]; relayBattery: BatteryState } {
  const pit = p.pit ?? newPitState();
  const c = activeCharger(p.facilities);
  const spares = sparesFor(c, pit.spares);
  if (p.batteryUpdatedAt === null || at <= p.batteryUpdatedAt) return { spares, relayBattery: pit.relayBattery };
  const dt = (at - p.batteryUpdatedAt) / 1000;
  return {
    spares: spares.map((s) => stepBattery(spec, s, -c.amps, dt)),
    relayBattery: relaySpec ? stepBattery(relaySpec, pit.relayBattery, -c.amps, dt) : pit.relayBattery,
  };
}
