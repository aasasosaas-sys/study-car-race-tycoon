"use client";

import { useProgress } from "@react-three/drei";
import LoadingScreen from "./LoadingScreen";

/** Loading screen over a 3D view while GLB models / textures are downloading. */
export default function ModelProgress({ label = "マシンを読み込み中" }: { label?: string }) {
  const { active, progress } = useProgress();
  if (!active) return null;
  return <LoadingScreen overlay progress={progress} label={label} />;
}
