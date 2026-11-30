"use client";

/**
 * Image-to-3D props (public/models/props/<id>.glb, built by scripts/blender/bake_prop.py: +Y up, base on y = 0,
 * front toward +Z). Rendered inside an AssetBoundary so a missing model falls back to `fallback`.
 */
import { Suspense, useMemo, type ReactNode } from "react";
import { useGLTF } from "@react-three/drei";
import AssetBoundary from "@/components/three/AssetBoundary";
import { asset } from "@/lib/assetPath";

export const propUrl = (id: string) => asset(`/models/props/${id}.glb`);

function Loaded({ id, scale, rotationY }: { id: string; scale: number; rotationY: number }) {
  const gltf = useGLTF(propUrl(id));
  const scene = useMemo(() => gltf.scene.clone(true), [gltf]);
  return <primitive object={scene} scale={scale} rotation-y={rotationY} />;
}

export default function PropModel({ id, scale = 1, rotationY = 0, fallback = null }: { id: string; scale?: number; rotationY?: number; fallback?: ReactNode }) {
  return (
    <AssetBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <Loaded id={id} scale={scale} rotationY={rotationY} />
      </Suspense>
    </AssetBoundary>
  );
}
