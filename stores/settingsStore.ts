"use client";

/**
 * Graphics settings (per device). Stored in localStorage: a viewer convenience, not game progress.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { ULTRA_ENABLED } from "@/lib/features";

export type QualityPreset = "auto" | "ultra" | "high" | "medium" | "low";
export type LodChoice = "auto" | 0 | 1 | 2;

export interface GraphicsDetail {
  /** Max device-pixel-ratio used for rendering (resolution) */
  maxDpr: number;
  shadows: boolean;
  /** Environment reflection map resolution */
  reflections: 64 | 128 | 256 | 512;
  antialias: boolean;
  /** Model detail in the race view (3 = ultra: the dense PC model, ~460k triangles) */
  raceLod: 0 | 1 | 2 | 3;
  /** Model detail in the garage */
  garageLod: 0 | 1 | 2;
  /** See-through canopy glass (costly extra render pass) */
  glassTransmission: boolean;
  /** Let the app lower quality automatically when the frame rate drops */
  adaptive: boolean;
  /** Frame rate cap for 3D views (0 = unlimited) */
  fpsLimit: 0 | 30 | 60 | 120;
}

export const PRESETS: Record<Exclude<QualityPreset, "auto">, GraphicsDetail> = {
  ultra: { maxDpr: 2, shadows: true, reflections: 512, antialias: true, raceLod: 3, garageLod: 0, glassTransmission: true, adaptive: false, fpsLimit: 0 },
  high: { maxDpr: 2, shadows: true, reflections: 256, antialias: true, raceLod: 1, garageLod: 0, glassTransmission: true, adaptive: false, fpsLimit: 0 },
  medium: { maxDpr: 1.5, shadows: true, reflections: 128, antialias: true, raceLod: 1, garageLod: 1, glassTransmission: false, adaptive: true, fpsLimit: 60 },
  low: { maxDpr: 1, shadows: false, reflections: 64, antialias: false, raceLod: 2, garageLod: 2, glassTransmission: false, adaptive: true, fpsLimit: 30 },
};

/** Presets offered on this build (no "ultra" on the web). */
export function availablePresets(): QualityPreset[] {
  return (Object.keys(PRESET_LABEL) as QualityPreset[]).filter((p) => p !== "ultra" || ULTRA_ENABLED);
}

export const PRESET_LABEL: Record<QualityPreset, string> = {
  auto: "自動",
  ultra: "超高",
  high: "高",
  medium: "中",
  low: "低",
};

export function isLikelyMobile(): boolean {
  if (typeof window === "undefined") return false;
  // iPadOS reports itself as a Mac ("Macintosh"); a touch screen gives it away
  const iPadAsMac = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
  return window.matchMedia("(max-width: 768px)").matches || iPadAsMac || /iPhone|iPad|Android/i.test(navigator.userAgent);
}

/** A PC with little memory or few cores (e.g. a budget laptop): treated like a phone. */
function isLowEndPc(): boolean {
  if (typeof navigator === "undefined") return false;
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  const cores = navigator.hardwareConcurrency;
  return (mem != null && mem <= 4) || (cores != null && cores <= 4);
}

/** What "auto" resolves to on this device. */
export function autoPreset(): Exclude<QualityPreset, "auto"> {
  return isLikelyMobile() || isLowEndPc() ? "medium" : "high";
}

interface SettingsState {
  preset: QualityPreset;
  /** Manual overrides on top of the preset (cleared when a preset is chosen) */
  overrides: Partial<GraphicsDetail>;
  showFps: boolean;
  soundOn: boolean;
  /** 0..1 */
  soundVolume: number;
  setPreset: (p: QualityPreset) => void;
  setDetail: <K extends keyof GraphicsDetail>(key: K, value: GraphicsDetail[K]) => void;
  setShowFps: (v: boolean) => void;
  setSoundOn: (v: boolean) => void;
  setSoundVolume: (v: number) => void;
  reset: () => void;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set) => ({
      preset: "auto",
      overrides: {},
      showFps: false,
      soundOn: true,
      soundVolume: 0.7,
      setPreset: (preset) => set({ preset, overrides: {} }),
      setDetail: (key, value) => set((s) => ({ overrides: { ...s.overrides, [key]: value } })),
      setShowFps: (showFps) => set({ showFps }),
      setSoundOn: (soundOn) => set({ soundOn }),
      setSoundVolume: (soundVolume) => set({ soundVolume: Math.min(1, Math.max(0, soundVolume)) }),
      reset: () => set({ preset: "auto", overrides: {}, showFps: false }),
    }),
    { name: "study-race-graphics", version: 1, storage: createJSONStorage(() => localStorage) },
  ),
);

/** Effective graphics detail = preset (auto resolved for this device) + manual overrides. */
export function useGraphics(): GraphicsDetail & { preset: QualityPreset; resolved: Exclude<QualityPreset, "auto">; showFps: boolean } {
  const { preset, overrides, showFps } = useSettings();
  // without the ultra models (web build) an "ultra" choice saved earlier falls back to "high"
  const resolved = preset === "auto" ? autoPreset() : preset === "ultra" && !ULTRA_ENABLED ? "high" : preset;
  const d = { ...PRESETS[resolved], ...overrides };
  if (!ULTRA_ENABLED && d.raceLod === 3) d.raceLod = 0;
  return { ...d, preset, resolved, showFps };
}
