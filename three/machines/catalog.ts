// Machine model catalog for the 3D garage. Paths are served from /public.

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

export const MACHINE_MODELS: MachineModelEntry[] = [
  {
    id: "machine-001",
    name: "Machine 001",
    lods: {
      0: "/models/machines/machine-001/machine-lod0.glb",
      1: "/models/machines/machine-001/machine-lod1.glb",
      2: "/models/machines/machine-001/machine-lod2.glb",
    },
    metadata: "/models/machines/machine-001/metadata.json",
    thumbnail: "/models/machines/machine-001/thumbnail.webp",
    paintMaterial: "paint_metallic_blue",
    legacy: "/models/machines/machine_001_sport/machine.glb",
  },
];

export const LOD_LABELS: Record<LodLevel, string> = {
  0: "ガレージ用（高品質）",
  1: "レース用",
  2: "軽量（スマホ）",
};

export const PAINT_SWATCHES = [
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
