// Machine model catalog for the 3D garage. Paths are served from /public.
import { LINEUP, machineModelUrl, machineThumbnail } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";

export type LodLevel = 0 | 1 | 2;

export interface MachineModelEntry {
  id: string;
  name: string;
  lods: Record<LodLevel, string>;
  metadata: string;
  thumbnail: string;
  /** Material name in the GLB that the paint picker recolors. */
  paintMaterial: string;
  /** Previous model kept for before/after comparison (single LOD). */
  legacy?: string;
}

export const MACHINE_MODELS: MachineModelEntry[] = LINEUP.map((m) => ({
  id: m.id,
  name: m.name,
  lods: { 0: asset(machineModelUrl(m.id, 0)), 1: asset(machineModelUrl(m.id, 1)), 2: asset(machineModelUrl(m.id, 2)) },
  metadata: asset(`/models/machines/${m.id}/metadata.json`),
  thumbnail: asset(machineThumbnail(m.id)),
  paintMaterial: "paint_main",
  legacy: m.id === "machine-001" ? asset("/models/machines/machine_001_sport/machine.glb") : undefined,
}));

export const LOD_LABELS: Record<LodLevel, string> = {
  0: "ガレージ用（高品質）",
  1: "レース用",
  2: "軽量（スマホ）",
};

export const PAINT_SWATCHES = [
  { name: "オリジナル", color: "" },
  { name: "ディープブルー", color: "#0a2a8c" },
  { name: "レーシングレッド", color: "#8c0a12" },
  { name: "ガンメタル", color: "#2a2d33" },
  { name: "パールホワイト", color: "#d8dde4" },
  { name: "ライムグリーン", color: "#3a8c0a" },
];

export interface PartMeta {
  id: string;
  object: string;
  kind?: string;
  material?: string;
  mass_g?: number;
  rotation_axis?: string;
  swappable?: boolean;
  machinable?: boolean;
  affects_performance?: string;
  dimensions_mm?: number[];
}

export interface MachineMetadata {
  id: string;
  size_mm: number[];
  lods: Record<string, { file: string; triangles: number; bytes: number }>;
  parts: PartMeta[];
}
