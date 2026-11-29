"use client";

import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { courseGeometry, type Pose } from "@/game/circuits/geometry";
import type { Course } from "@/game/circuits/course";
import type { SimState } from "@/game/simulation/run";

const LANE_WIDTH = 0.115;
const WALL_HEIGHT = 0.045;
const WALL_THICK = 0.006;

/** layout (x, y, z-up) → three (x, y-up, z) */
function toThree(p: { x: number; y: number; z: number }, out = new THREE.Vector3()) {
  return out.set(p.x, p.z, -p.y);
}

function leftNormal(p: Pose) {
  return new THREE.Vector3(-Math.sin(p.heading), 0, -Math.cos(p.heading));
}

function buildTrack(course: Course) {
  const g = courseGeometry(course);
  const n = Math.ceil(g.lapLength / 0.02);
  const road: number[] = [];
  const wallL: number[] = [];
  const wallR: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const pose = g.poseAt((i / n) * g.lapLength);
    const c = toThree(pose);
    const l = leftNormal(pose);
    const half = LANE_WIDTH / 2;
    const a = c.clone().addScaledVector(l, half);
    const b = c.clone().addScaledVector(l, -half);
    road.push(a.x, a.y + 0.0005, a.z, b.x, b.y + 0.0005, b.z);
    for (const [arr, side] of [[wallL, 1], [wallR, -1]] as const) {
      const inner = c.clone().addScaledVector(l, side * half);
      const outer = c.clone().addScaledVector(l, side * (half + WALL_THICK));
      arr.push(inner.x, inner.y, inner.z, inner.x, inner.y + WALL_HEIGHT, inner.z, outer.x, outer.y + WALL_HEIGHT, outer.z, outer.x, outer.y, outer.z);
    }
    if (i < n) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(road, 3));
  roadGeo.setIndex(idx);
  roadGeo.computeVertexNormals();
  const wallGeo = (arr: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
    const wi: number[] = [];
    for (let i = 0; i < n; i++) {
      const k = i * 4;
      for (let f = 0; f < 3; f++) wi.push(k + f, k + f + 4, k + f + 1, k + f + 1, k + f + 4, k + f + 5);
    }
    geo.setIndex(wi);
    geo.computeVertexNormals();
    return geo;
  };
  return { geometry: g, roadGeo, wallL: wallGeo(wallL), wallR: wallGeo(wallR) };
}

function Machine({ url, getState, geometry, follow }: { url: string; getState: () => SimState | null; geometry: ReturnType<typeof courseGeometry>; follow: boolean }) {
  const gltf = useGLTF(url);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf]);
  const group = useRef<THREE.Group>(null);
  const spinners = useMemo(() => {
    const out: THREE.Object3D[] = [];
    scene.traverse((o) => {
      if (/^(Wheel|Tire)_(FL|FR|RL|RR)$/.test(o.name)) out.push(o);
    });
    return out;
  }, [scene]);
  const { camera } = useThree();
  const tmp = useMemo(() => ({ pos: new THREE.Vector3(), fwd: new THREE.Vector3(), cam: new THREE.Vector3(), look: new THREE.Vector3() }), []);

  useFrame((_, dt) => {
    const st = getState();
    const g = group.current;
    if (!g) return;
    const pose = geometry.poseAt(st?.s ?? 0);
    toThree(pose, tmp.pos);
    g.position.copy(tmp.pos);
    g.rotation.set(0, pose.heading, pose.pitch, "YZX");
    const v = st?.v ?? 0;
    spinners.forEach((o) => o.rotateZ((-v / 0.013) * dt));
    if (follow) {
      tmp.fwd.set(Math.cos(pose.heading), 0, -Math.sin(pose.heading));
      tmp.cam.copy(tmp.pos).addScaledVector(tmp.fwd, -0.42).add(new THREE.Vector3(0, 0.2, 0));
      camera.position.lerp(tmp.cam, 1 - Math.exp(-dt * 4));
      tmp.look.copy(tmp.pos).addScaledVector(tmp.fwd, 0.15);
      camera.lookAt(tmp.look);
    }
  });

  return (
    <group ref={group}>
      <primitive object={scene} />
    </group>
  );
}

function OverviewCamera({ geometry, active }: { geometry: ReturnType<typeof courseGeometry>; active: boolean }) {
  const { camera } = useThree();
  const target = useMemo(() => {
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < 200; i++) box.expandByPoint(toThree(geometry.poseAt((i / 200) * geometry.lapLength), v));
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const d = Math.max(size.x, size.z);
    return { c, pos: new THREE.Vector3(c.x + d * 0.15, c.y + d * 1.05, c.z + d * 0.75) };
  }, [geometry]);
  useFrame((_, dt) => {
    if (!active) return;
    camera.position.lerp(target.pos, 1 - Math.exp(-dt * 3));
    camera.lookAt(target.c);
  });
  return null;
}

export default function RaceView({ course, getState, modelUrl, follow }: { course: Course; getState: () => SimState | null; modelUrl: string; follow: boolean }) {
  const track = useMemo(() => buildTrack(course), [course]);
  useEffect(
    () => () => {
      track.roadGeo.dispose();
      track.wallL.dispose();
      track.wallR.dispose();
    },
    [track],
  );
  return (
    <Canvas dpr={[1, 1.75]} camera={{ position: [1.5, 2.5, 3], fov: 45, near: 0.01, far: 60 }} gl={{ antialias: true, toneMapping: THREE.AgXToneMapping }}>
      <color attach="background" args={["#0a0c11"]} />
      <fog attach="fog" args={["#0a0c11", 6, 18]} />
      <Environment resolution={64} frames={1} environmentIntensity={1.1}>
        <Lightformer form="rect" intensity={2.2} position={[0, 3, 0]} rotation-x={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[-4, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 1, 1]} color="#6fa2ff" />
        <Lightformer form="rect" intensity={1} position={[4, 1, -2]} rotation-y={-Math.PI / 2} scale={[6, 1, 1]} />
      </Environment>
      <hemisphereLight args={["#bcd3ff", "#101216", 0.6]} />
      <directionalLight position={[3, 5, 2]} intensity={1.4} />
      <mesh geometry={track.roadGeo}>
        <meshStandardMaterial color="#c9ced6" roughness={0.6} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={track.wallL}>
        <meshStandardMaterial color="#e8ecf2" roughness={0.45} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={track.wallR}>
        <meshStandardMaterial color="#2f6bff" roughness={0.4} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]}>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#14171d" roughness={0.9} />
      </mesh>
      <ContactShadows position={[0, 0.0008, 0]} scale={12} blur={1.5} opacity={0.5} far={0.3} resolution={512} />
      <Suspense fallback={null}>
        <Machine url={modelUrl} getState={getState} geometry={track.geometry} follow={follow} />
      </Suspense>
      <OverviewCamera geometry={track.geometry} active={!follow} />
    </Canvas>
  );
}
