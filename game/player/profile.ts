/** Player profile (pure data) and helpers. Persisted on the client for now; server later. */
import { STARTING_BALANCE } from "../config/economy";
import { BASIC_CHARGER_AMPS } from "../config/sim";
import type { Wallet } from "../economy/rewards";
import type { BatterySpec, BatteryState } from "../machines/types";
import type { Facilities } from "../simulation/run";
import { stepBattery } from "../physics/powertrain";

export const PROFILE_VERSION = 1;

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
  coins: number;
  researchTenths: number;
  unlocked: string[];
  simVersion: number;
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
    facilities: { autoPitCharger: false },
    inventory: {},
    history: [],
  };
}

/** The basic charger keeps charging while the app is closed. */
export function batteryAt(spec: BatterySpec, p: Profile, at: number): BatteryState {
  if (p.batteryUpdatedAt === null || at <= p.batteryUpdatedAt) return p.battery;
  const dt = (at - p.batteryUpdatedAt) / 1000;
  return stepBattery(spec, p.battery, -BASIC_CHARGER_AMPS, dt);
}
