/**
 * The machine lineup: body characteristics (mass, CG height, drag) and shop data.
 * Drivetrain parts (motor, gear, tires, rollers, battery) are common and swappable.
 */
import { MACHINE_001 } from "./catalog";
import { MACHINE_COLORS } from "./colors";
import { customMachine, machineMods, machineWork } from "../custom/registry";
import { workEffect } from "../custom/machining";
import type { MachineSpec } from "./types";
import { scalePrice } from "../config/economy";

export interface LineupEntry {
  id: string;
  name: string;
  /** Short Japanese tagline shown in the shop */
  tagline: string;
  price: number;
  /** Body-specific characteristics (overrides of the machine-001 base) */
  baseMassKg: number;
  cgHeight: number;
  dragArea: number;
  /**
   * Chassis layout: "single" = single-shaft motor at the rear driving a propeller shaft,
   * "double" = double-shaft motor in the middle driving both axles directly (fewer losses).
   * Motors and gear sets of one layout do not fit the other.
   */
  chassis: Chassis;
  /** Largest tyre diameter the body's wheel arches clear [mm] */
  maxTireMm: number;
}

export type Chassis = "single" | "double";
export const CHASSIS_LABEL: Record<Chassis, string> = { single: "片軸シャーシ", double: "両軸シャーシ" };

const BASE_LINEUP: LineupEntry[] = [
  { id: "machine-001", name: "Machine 001", tagline: "バランス型の初号機", price: 0, baseMassKg: 0.065, cgHeight: 0.0175, dragArea: 0.0018, chassis: "single", maxTireMm: 28 },
  { id: "machine-002", name: "Crimson Arrow", tagline: "空気抵抗が小さく最高速寄り", price: 4000, baseMassKg: 0.063, cgHeight: 0.0172, dragArea: 0.0014, chassis: "single", maxTireMm: 26 },
  { id: "machine-003", name: "Iron Bison", tagline: "重いが低重心。コーナーに強い", price: 4500, baseMassKg: 0.076, cgHeight: 0.016, dragArea: 0.0024, chassis: "double", maxTireMm: 31 },
  { id: "machine-004", name: "Neon Fang", tagline: "攻撃的なフィン。コーナー寄り", price: 5000, baseMassKg: 0.066, cgHeight: 0.0168, dragArea: 0.0022, chassis: "double", maxTireMm: 28 },
  { id: "machine-005", name: "Silver Comet", tagline: "滑らかな流線形。最高速重視", price: 6000, baseMassKg: 0.064, cgHeight: 0.0176, dragArea: 0.0012, chassis: "single", maxTireMm: 26 },
  { id: "machine-006", name: "Solar Flare", tagline: "超軽量。加速と省エネ", price: 6000, baseMassKg: 0.055, cgHeight: 0.0178, dragArea: 0.0018, chassis: "single", maxTireMm: 28 },
  { id: "machine-007", name: "Midnight Ghost", tagline: "ステルス形状の万能型", price: 7000, baseMassKg: 0.065, cgHeight: 0.017, dragArea: 0.0016, chassis: "double", maxTireMm: 28 },
  { id: "machine-008", name: "Arctic Lynx", tagline: "低抵抗で電池が長持ち", price: 7500, baseMassKg: 0.062, cgHeight: 0.0174, dragArea: 0.0013, chassis: "single", maxTireMm: 28 },
  { id: "machine-009", name: "Magma Core", tagline: "高重心だが大型ウイングで迫力", price: 8000, baseMassKg: 0.068, cgHeight: 0.0185, dragArea: 0.0026, chassis: "double", maxTireMm: 31 },
  { id: "machine-010", name: "Thunder Rook", tagline: "重量級の安定感", price: 9000, baseMassKg: 0.078, cgHeight: 0.0165, dragArea: 0.0024, chassis: "single", maxTireMm: 31 },
  { id: "machine-011", name: "Emerald Viper", tagline: "低くワイド。低重心＆低抵抗", price: 11000, baseMassKg: 0.063, cgHeight: 0.0158, dragArea: 0.0015, chassis: "double", maxTireMm: 26 },
  { id: "machine-012", name: "Royal Blitz", tagline: "最上位機。軽量・低重心・低抵抗", price: 15000, baseMassKg: 0.058, cgHeight: 0.016, dragArea: 0.0013, chassis: "double", maxTireMm: 28 },
  { id: "machine-013", name: "Aurora Edge", tagline: "サメ鼻のキャブフォワード。軽く低く空気をよく切る", price: 12000, baseMassKg: 0.06, cgHeight: 0.0163, dragArea: 0.0013, chassis: "double", maxTireMm: 28 },
  { id: "machine-014", name: "Terra Crawler", tagline: "大径タイヤのモンスタートラック。重く高重心だが凹凸とジャンプに強い", price: 14000, baseMassKg: 0.079, cgHeight: 0.0205, dragArea: 0.0021, chassis: "double", maxTireMm: 31 },
  { id: "machine-015", name: "Dune Striker", tagline: "ロールケージのラリートラギー。大径タイヤが入る万能オフローダー", price: 13000, baseMassKg: 0.069, cgHeight: 0.0185, dragArea: 0.0017, chassis: "single", maxTireMm: 31 },
  { id: "machine-016", name: "Rust Runner", tagline: "レトロなピックアップレーサー。抵抗は大きいが粘り強い", price: 10000, baseMassKg: 0.071, cgHeight: 0.0172, dragArea: 0.0023, chassis: "double", maxTireMm: 28 },
  { id: "machine-017", name: "Storm Rider", tagline: "フルカウル。空気抵抗が小さく最高速寄り", price: 8500, baseMassKg: 0.062, cgHeight: 0.0168, dragArea: 0.0012, chassis: "single", maxTireMm: 26 },
  { id: "machine-018", name: "Blaze Hornet", tagline: "バギー型のレーサー。加速と安定のバランス", price: 7000, baseMassKg: 0.064, cgHeight: 0.0178, dragArea: 0.0019, chassis: "single", maxTireMm: 28 },
  { id: "machine-019", name: "Frost Phantom", tagline: "ステルス形の両軸機。低重心で直線が速い", price: 12500, baseMassKg: 0.061, cgHeight: 0.0162, dragArea: 0.0014, chassis: "double", maxTireMm: 26 },
  { id: "machine-020", name: "Sand Viper", tagline: "砂漠ラリー。大径タイヤで凹凸に強い", price: 9500, baseMassKg: 0.07, cgHeight: 0.0195, dragArea: 0.0018, chassis: "single", maxTireMm: 31 },
  { id: "machine-021", name: "Neon Surge", tagline: "ネオン配色の両軸レーサー。軽快", price: 13500, baseMassKg: 0.06, cgHeight: 0.0165, dragArea: 0.0015, chassis: "double", maxTireMm: 28 },
  { id: "machine-022", name: "Iron Titan", tagline: "重装甲トラック。重く安定して凹凸に強い", price: 11000, baseMassKg: 0.082, cgHeight: 0.019, dragArea: 0.0026, chassis: "double", maxTireMm: 31 },
  { id: "machine-023", name: "Azure Wing", tagline: "フォーミュラ。超軽量で加速が鋭い", price: 9000, baseMassKg: 0.056, cgHeight: 0.0174, dragArea: 0.0017, chassis: "single", maxTireMm: 26 },
  { id: "machine-024", name: "Crimson Fury", tagline: "90年代風のクラシックレーサー", price: 6500, baseMassKg: 0.065, cgHeight: 0.0172, dragArea: 0.0019, chassis: "single", maxTireMm: 26 },
  { id: "machine-025", name: "Mud Bulldog", tagline: "ジープ風オフローダー。登坂に強い", price: 8000, baseMassKg: 0.074, cgHeight: 0.02, dragArea: 0.0022, chassis: "single", maxTireMm: 31 },
  { id: "machine-026", name: "Solar Arrow", tagline: "超低抵抗の速度記録機。最上位", price: 16000, baseMassKg: 0.059, cgHeight: 0.0158, dragArea: 0.0011, chassis: "double", maxTireMm: 26 },
  { id: "machine-027", name: "Ghost Ronin", tagline: "侍モチーフ。装甲で着地に強い", price: 12000, baseMassKg: 0.066, cgHeight: 0.0168, dragArea: 0.0018, chassis: "double", maxTireMm: 28 },
  { id: "machine-028", name: "Coral Breeze", tagline: "レトロなバン型。抵抗は大きいが楽しい", price: 7500, baseMassKg: 0.069, cgHeight: 0.0182, dragArea: 0.0024, chassis: "single", maxTireMm: 28 },
  { id: "machine-029", name: "Thunder Hawk", tagline: "鷹モチーフ。コーナーに強い", price: 10500, baseMassKg: 0.063, cgHeight: 0.0166, dragArea: 0.0016, chassis: "double", maxTireMm: 28 },
  { id: "machine-030", name: "Quantum Pulse", tagline: "SF風。低抵抗で電池が長持ち", price: 14500, baseMassKg: 0.06, cgHeight: 0.016, dragArea: 0.0013, chassis: "double", maxTireMm: 26 },
  { id: "machine-031", name: "Rally Comet", tagline: "ラリーカー風。オールラウンダー", price: 8500, baseMassKg: 0.066, cgHeight: 0.0175, dragArea: 0.0019, chassis: "single", maxTireMm: 28 },
  { id: "machine-032", name: "Obsidian King", tagline: "最上級のフラッグシップ。全方位に強い", price: 18000, baseMassKg: 0.058, cgHeight: 0.0158, dragArea: 0.0012, chassis: "double", maxTireMm: 28 },
];

/** Prices are the catalogue values above × PRICE_SCALE. */
export const LINEUP: LineupEntry[] = BASE_LINEUP.map((m) => ({ ...m, price: scalePrice(m.price) }));

/** Lineup machine, or a player-made machine built on one of the lineup body shapes. */
export function lineupEntry(id: string): LineupEntry {
  const found = LINEUP.find((m) => m.id === id);
  if (found) return found;
  const c = customMachine(id);
  if (c) {
    const base = LINEUP.find((m) => m.id === c.baseModel) ?? LINEUP[0];
    // the wheel arches: a body cut for 31 mm tyres is a little heavier and taller, one for 26 mm sleeker
    const arch = c.maxTireMm === 31 ? { m: 0.003, cg: 0.0006, d: 0.0002 } : c.maxTireMm === 26 ? { m: -0.001, cg: -0.0003, d: -0.0001 } : { m: 0, cg: 0, d: 0 };
    return { ...base, id: c.id, name: c.name, tagline: "自作カー", price: 0, chassis: c.chassis, maxTireMm: c.maxTireMm, baseMassKg: base.baseMassKg + arch.m, cgHeight: base.cgHeight + arch.cg, dragArea: base.dragArea + arch.d };
  }
  return LINEUP[0];
}

/** Display name (the player's nickname if set). */
export function machineDisplayName(id: string): string {
  return machineMods(id).nickname || lineupEntry(id).name;
}

export function machineSpecFor(id: string): MachineSpec {
  const e = lineupEntry(id);
  const mods = machineMods(id);
  // the double-shaft layout drives both axles directly: fewer drivetrain losses
  const eff = e.chassis === "double" ? MACHINE_001.drivetrainEfficiency + 0.05 : MACHINE_001.drivetrainEfficiency;
  void mods;
  // hands-on body work: drilled / sanded shell is lighter, lower CG, but weaker
  const fx = workEffect(machineWork(id), e.baseMassKg + MACHINE_001.motor.massKg + MACHINE_001.battery.massKg, e.cgHeight);
  return {
    ...MACHINE_001,
    id: e.id,
    name: e.name,
    baseMassKg: Math.max(0.035, e.baseMassKg - fx.massRemovedKg),
    cgHeight: e.cgHeight + fx.cgDelta,
    dragArea: e.dragArea,
    drivetrainEfficiency: eff,
    bodyStrength: fx.strength,
  };
}

/** Which lineup body / 3D model a machine id uses (custom machines reuse a lineup body). */
export function machineModelId(id: string): string {
  return customMachine(id)?.baseModel ?? (LINEUP.some((m) => m.id === id) ? id : LINEUP[0].id);
}

/** Path under /public (prefix with the deployment base path via lib/assetPath when used as a URL). */
/** lod 3 = the PC ultra model (machine-ultra.glb). */
export function machineModelUrl(id: string, lod: 0 | 1 | 2 | 3): string {
  if (lod === 3) return `/models/machines/${machineModelId(id)}/machine-ultra.glb`;
  return `/models/machines/${machineModelId(id)}/machine-lod${lod}.glb`;
}

export function machineThumbnail(id: string): string {
  return `/models/machines/${machineModelId(id)}/thumbnail.webp`;
}

/** Transparent three-quarter render used on the home screen (scripts/blender/render_hero.py). */
export function machineHero(id: string): string {
  return `/models/machines/${machineModelId(id)}/hero.webp`;
}

/** Theme colour of a machine: the player's paint if set, else the colour of its body. */
export function machineColor(id: string): string {
  return machineMods(id).paint || MACHINE_COLORS[machineModelId(id)] || "#3b82f6";
}
