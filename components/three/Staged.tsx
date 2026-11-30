"use client";

/**
 * Spreads the start-up cost of a 3D scene over several frames without lowering quality:
 *  - children mount `delay` frames after the scene starts (the track and machine come first)
 *  - their shaders are compiled with renderer.compileAsync (KHR_parallel_shader_compile, off the main
 *    thread where supported) and their textures uploaded, while the group is still hidden
 *  - the group shows once that is done, so no single frame has to do all of it
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useThree } from "@react-three/fiber";
import type * as THREE from "three";

const TEX_KEYS = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "alphaMap"] as const;

export default function Staged({ delay = 0, children }: { delay?: number; children: ReactNode }) {
  const [mounted, setMounted] = useState(delay <= 0);
  const [ready, setReady] = useState(false);
  const ref = useRef<THREE.Group>(null);
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera);
  const scene = useThree((s) => s.scene);

  useEffect(() => {
    if (mounted) return;
    let n = 0;
    let id = 0;
    const step = () => {
      if (++n >= delay) setMounted(true);
      else id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [mounted, delay]);

  useLayoutEffect(() => {
    const g = ref.current;
    if (!mounted || !g) return;
    let alive = true;
    g.visible = true; // compile() only walks visible objects
    g.traverse((o) => {
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      for (const mat of Array.isArray(m) ? m : [m]) {
        for (const k of TEX_KEYS) {
          const t = (mat as unknown as Record<string, THREE.Texture | null | undefined>)[k];
          if (t && t.image) gl.initTexture(t);
        }
      }
    });
    const done = () => alive && setReady(true);
    try {
      gl.compileAsync(g, camera, scene).then(done, done);
    } catch {
      done();
    }
    g.visible = false;
    return () => {
      alive = false;
    };
  }, [mounted, gl, camera, scene]);

  if (!mounted) return null;
  return (
    <group ref={ref} visible={ready}>
      {children}
    </group>
  );
}
