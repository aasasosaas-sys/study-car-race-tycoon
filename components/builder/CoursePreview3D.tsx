"use client";

/**
 * Instant "image" of a course while building it: the real track geometry (walls, textures, supports) in the
 * event venue, rendered live. Orbit / pinch to look around; it slowly turns by itself.
 */
import { Suspense, useEffect, useMemo } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { Course } from "@/game/circuits/course";
import { buildTrack, FloorMaterial, HallBackdrop, Pillars, TrackMaterial, TrackWalls } from "@/components/race/RaceView";
import Venue from "@/components/race/Venue";
import AssetBoundary from "@/components/three/AssetBoundary";

function Track({ course }: { course: Course }) {
  const track = useMemo(() => buildTrack(course), [course]);
  useEffect(
    () => () => {
      for (const g of [track.roadGeo, track.wallL, track.wallR, track.rimL, track.rimR, track.slab]) g.dispose();
    },
    [track],
  );
  const box = useMemo(() => {
    const b = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < 200; i++) {
      const p = track.geometry.poseAt((i / 200) * track.geometry.lapLength);
      b.expandByPoint(v.set(p.x, p.z, -p.y));
    }
    return b;
  }, [track]);
  const c = box.getCenter(new THREE.Vector3());
  const size = Math.max(1, box.getSize(new THREE.Vector3()).length());
  return (
    <>
      <mesh geometry={track.roadGeo}>
        <Suspense fallback={<meshStandardMaterial vertexColors roughness={0.6} side={THREE.DoubleSide} />}>
          <TrackMaterial />
        </Suspense>
      </mesh>
      <Pillars points={track.pillars} />
      <AssetBoundary>
        <Suspense fallback={null}>
          <TrackWalls track={track} />
        </Suspense>
      </AssetBoundary>
      <mesh geometry={track.slab}>
        <meshStandardMaterial color="#1c2230" roughness={0.6} metalness={0.2} side={THREE.DoubleSide} />
      </mesh>
      <AssetBoundary>
        <Suspense fallback={null}>
          <Venue geometry={track.geometry} />
        </Suspense>
      </AssetBoundary>
      <OrbitControls target={[c.x, c.y, c.z]} autoRotate autoRotateSpeed={0.6} enableDamping maxPolarAngle={Math.PI * 0.48} minDistance={0.3} maxDistance={size * 2.5} makeDefault />
      <CameraFit center={c} size={size} />
    </>
  );
}

/** Frame the whole course whenever its size changes. */
function CameraFit({ center, size }: { center: THREE.Vector3; size: number }) {
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    camera.position.set(center.x + size * 0.35, center.y + size * 0.55, center.z + size * 0.75);
    camera.lookAt(center);
  }, [camera, center, size]);
  return null;
}

export default function CoursePreview3D({ course }: { course: Course }) {
  return (
    <div className="h-72 overflow-hidden rounded-2xl bg-[#0a0c11]">
      <Canvas dpr={[1, 1.5]} camera={{ position: [1.6, 2.2, 2.8], fov: 45, near: 0.01, far: 60 }} gl={{ toneMapping: THREE.AgXToneMapping }}>
        <Suspense fallback={<color attach="background" args={["#0a0c11"]} />}>
          <HallBackdrop />
        </Suspense>
        <Environment resolution={128} frames={1} environmentIntensity={1.1}>
          <Lightformer form="rect" intensity={2.2} position={[0, 3, 0]} rotation-x={Math.PI / 2} scale={[6, 4, 1]} />
          <Lightformer form="rect" intensity={1.2} position={[-4, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 1, 1]} color="#6fa2ff" />
        </Environment>
        <hemisphereLight args={["#bcd3ff", "#101216", 0.6]} />
        <directionalLight position={[3, 5, 2]} intensity={1.4} />
        <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]}>
          <planeGeometry args={[40, 40]} />
          <Suspense fallback={<meshStandardMaterial color="#14171d" roughness={0.9} />}>
            <FloorMaterial />
          </Suspense>
        </mesh>
        <Track course={course} />
      </Canvas>
    </div>
  );
}
