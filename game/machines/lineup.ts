/**
 * The machine lineup: body characteristics (mass, CG height, drag) and shop data.
 * Drivetrain parts (motor, gear, tires, rollers, battery) are common and swappable.
 */
import { MACHINE_001 } from "./catalog";
import type { MachineSpec } from "./types";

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

export const LINEUP: LineupEntry[] = [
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
];

export function lineupEntry(id: string): LineupEntry {
  return LINEUP.find((m) => m.id === id) ?? LINEUP[0];
}

export function machineSpecFor(id: string): MachineSpec {
  const e = lineupEntry(id);
  // the double-shaft layout drives both axles directly: fewer drivetrain losses
  const eff = e.chassis === "double" ? MACHINE_001.drivetrainEfficiency + 0.05 : MACHINE_001.drivetrainEfficiency;
  return { ...MACHINE_001, id: e.id, name: e.name, baseMassKg: e.baseMassKg, cgHeight: e.cgHeight, dragArea: e.dragArea, drivetrainEfficiency: eff };
}

/** Path under /public (prefix with the deployment base path via lib/assetPath when used as a URL). */
export function machineModelUrl(id: string, lod: 0 | 1 | 2): string {
  return `/models/machines/${id}/machine-lod${lod}.glb`;
}

export function machineThumbnail(id: string): string {
  return `/models/machines/${id}/thumbnail.webp`;
}
