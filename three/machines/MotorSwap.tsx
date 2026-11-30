"use client";

import { Suspense, useEffect } from "react";
import { useGLTF } from "@react-three/drei";
import type * as THREE from "three";
import AssetBoundary from "@/components/three/AssetBoundary";
import { propUrl } from "@/three/props/PropModel";
import { swapMotor } from "./aiMotor";

function Swap({ root }: { root: THREE.Object3D }) {
  const gltf = useGLTF(propUrl("motor"));
  useEffect(() => swapMotor(root, gltf.scene), [root, gltf]);
  return null;
}

/** Puts the image-to-3D motor into a machine model; without the model file nothing changes. */
export default function MotorSwap({ root }: { root: THREE.Object3D }) {
  return (
    <AssetBoundary>
      <Suspense fallback={null}>
        <Swap root={root} />
      </Suspense>
    </AssetBoundary>
  );
}
