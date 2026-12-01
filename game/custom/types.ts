/** Player-made content: custom courses, custom machines and per-machine body mods (pure data). */
import type { Course, Segment } from "../circuits/course";
import type { Chassis } from "../machines/lineup";
import { scalePrice } from "../config/economy";

export interface JudgeRun {
  build: string;
  label: string;
  laps: number;
  courseOuts: number;
  cleanRatio: number;
  bestLapS: number | null;
}

export interface JudgeResult {
  version: number;
  /** 0 (anyone finishes) .. 1 (nobody finishes) */
  difficulty: number;
  multiplier: number;
  /** at least one reference machine finished laps without flying off */
  verified: boolean;
  runs: JudgeRun[];
  warnings: string[];
  judgedAt: number;
}

export interface CustomCourse {
  /** the playable course (layout + automatic closing path), id "custom-…" */
  course: Course;
  /** the sections as the player placed them (without the closing path) */
  layout: Segment[];
  autoClose: boolean;
  createdAt: number;
  judge: JudgeResult | null;
}

/** Body mods any owned machine can get (each has an upside and a downside). */
export interface MachineMods {
  nickname?: string;
  /** main paint colour (#rrggbb); undefined = factory colour */
  paint?: string;
  /** 0..3: lighter body (faster, but lighter machines are thrown off jumps more easily) */
  lighten: number;
  /** 0..3: lower body (lower CG = faster corners, but scrapes more on banks and steep climbs) */
  lowdown: number;
  /** 0..2: aero cowl (less drag, a little heavier) */
  aero: number;
}

export const NO_MODS: MachineMods = { lighten: 0, lowdown: 0, aero: 0 };

export const MOD_LIMITS = { lighten: 3, lowdown: 3, aero: 2 } as const;
export const MOD_PRICE = { lighten: 800, lowdown: 1000, aero: 1200 } as const;
export const MOD_LABEL = { lighten: "肉抜き（軽量化）", lowdown: "ローダウン（低重心）", aero: "空力カウル" } as const;

/** A machine designed by the player on one of the 12 body shapes. */
export interface CustomMachine {
  id: string;
  name: string;
  /** lineup machine whose body shape / 3D model is used */
  baseModel: string;
  chassis: Chassis;
  /** wheel-arch clearance [mm] */
  maxTireMm: 26 | 28 | 31;
  createdAt: number;
}

export const CUSTOM_MACHINE_PRICE = scalePrice(6000);
