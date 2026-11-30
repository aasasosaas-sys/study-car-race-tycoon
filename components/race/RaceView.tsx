"use client";

import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, PerformanceMonitor, useGLTF, useTexture } from "@react-three/drei";
import { asset } from "@/lib/assetPath";
import * as THREE from "three";
import { courseGeometry, type Pose, type Section } from "@/game/circuits/geometry";
import type { Course } from "@/game/circuits/course";
import type { SimState } from "@/game/simulation/run";
import FrameLimiter from "@/components/three/FrameLimiter";
import { applyPartVisuals } from "@/three/machines/partVisuals";
import { applyMachining, type MachiningVisual } from "@/three/machines/machiningVisuals";
import type { MachineWork } from "@/game/custom/machining";
import { spatial } from "@/audio/spatial";
import type { Equipped } from "@/game/parts/build";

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

const C_ROAD = new THREE.Color("#c9ced6");
const C_DARK = new THREE.Color("#3a3f48");
const C_WASH = new THREE.Color("#e0782f");
const C_WAVE = new THREE.Color("#9fc0ff");
const C_JUMP = new THREE.Color("#f2c200");
const C_BANK = new THREE.Color("#b9c3d3");
const C_BUMPS = new THREE.Color("#7fa8ff");
const C_ROCK = new THREE.Color("#d14b4b");
const C_DIGI = new THREE.Color("#8d96a6");

function sectionAt(sections: Section[], s: number): Section | undefined {
  return sections.find((x) => s >= x.start && s < x.end);
}

/** Road colour along the lap: start line, washboard stripes, wave tint, jump chevrons, banks. */
function roadColor(sections: Section[], s: number, out: THREE.Color) {
  if (s < 0.03) return out.copy(Math.floor(s / 0.01) % 2 ? C_DARK : C_ROAD);
  const sec = sectionAt(sections, s);
  if (!sec) return out.copy(C_ROAD);
  if (sec.kind === "wave" && sec.style === "bumps") return out.copy(C_BUMPS);
  if (sec.rocking) return out.copy(Math.floor((s - sec.start) / 0.08) % 2 ? C_ROCK : C_ROAD);
  if (sec.digital) return out.copy(Math.floor((s - sec.start) / 0.09) % 2 ? C_DIGI : C_ROAD);
  if (sec.kind === "wave") return sec.style === "washboard" ? out.copy(Math.floor((s - sec.start) / 0.03) % 2 ? C_DARK : C_WASH) : out.copy(C_WAVE);
  if ((sec.kind === "slope" || sec.kind === "straight") && (sec.launch || sections[sections.indexOf(sec) + 1]?.launch || sections[sections.indexOf(sec) + 1]?.air)) return out.copy(Math.floor((s - sec.start) / 0.05) % 2 ? C_DARK : C_JUMP);
  if (sec.kind === "corner" && sec.bankDeg) return out.copy(C_BANK);
  return out.copy(C_ROAD);
}

function buildTrack(course: Course) {
  const g = courseGeometry(course);
  const n = Math.ceil(g.lapLength / 0.01);
  const road: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const wallL: number[] = [];
  const wallR: number[] = [];
  const idx: number[] = [];
  const col = new THREE.Color();
  const pillars: THREE.Vector3[] = [];
  const skip: boolean[] = [];
  let nextPillar = 0;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * g.lapLength;
    const pose = g.poseAt(s);
    const c = toThree(pose);
    const l = leftNormal(pose);
    const half = LANE_WIDTH / 2;
    const tilt = Math.sin(pose.roll); // banked: left (inside) edge down, right edge up
    const a = c.clone().addScaledVector(l, half);
    a.y -= half * tilt;
    const b = c.clone().addScaledVector(l, -half);
    b.y += half * tilt;
    road.push(a.x, a.y + 0.0005, a.z, b.x, b.y + 0.0005, b.z);
    // texture: one tile per track piece (0.36 m), across the lane width
    uvs.push(0, s / 0.36, 1, s / 0.36);
    roadColor(g.sections, s, col);
    colors.push(col.r, col.g, col.b, col.r, col.g, col.b);
    for (const [arr, side] of [[wallL, 1], [wallR, -1]] as const) {
      const inner = c.clone().addScaledVector(l, side * half);
      const outer = c.clone().addScaledVector(l, side * (half + WALL_THICK));
      inner.y -= side * half * tilt;
      outer.y -= side * (half + WALL_THICK) * tilt;
      arr.push(inner.x, inner.y, inner.z, inner.x, inner.y + WALL_HEIGHT, inner.z, outer.x, outer.y + WALL_HEIGHT, outer.z, outer.x, outer.y, outer.z);
    }
    // supports under raised track (bridges, jump ramps, hills, banks' high edge)
    const high = Math.max(a.y, b.y);
    if (s >= nextPillar && high > 0.03) {
      pillars.push(new THREE.Vector3(c.x, high, c.z));
      nextPillar = s + 0.2;
    }
    const gap = !!sectionAt(g.sections, s + 0.5 * (g.lapLength / n))?.air;
    skip.push(gap);
    if (i < n && !gap) {
      const k = i * 2;
      idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
  }
  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute("position", new THREE.Float32BufferAttribute(road, 3));
  roadGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  roadGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  roadGeo.setIndex(idx);
  roadGeo.computeVertexNormals();
  const wallGeo = (arr: number[]) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(arr, 3));
    const wi: number[] = [];
    for (let i = 0; i < n; i++) {
      if (skip[i]) continue;
      const k = i * 4;
      for (let f = 0; f < 3; f++) wi.push(k + f, k + f + 4, k + f + 1, k + f + 1, k + f + 4, k + f + 5);
    }
    geo.setIndex(wi);
    geo.computeVertexNormals();
    return geo;
  };
  // no pillar may stand on a lower part of the track (the crossover under a lane-change bridge)
  const below: THREE.Vector3[] = [];
  for (let i = 0; i < 600; i++) below.push(toThree(g.poseAt((i / 600) * g.lapLength)));
  const clear = pillars.filter((p) => !below.some((q) => q.y < p.y - 0.03 && Math.hypot(q.x - p.x, q.z - p.z) < LANE_WIDTH));
  return { geometry: g, roadGeo, wallL: wallGeo(wallL), wallR: wallGeo(wallR), pillars: clear };
}

/** Event-hall photo behind the track (generated asset). */
function HallBackdrop() {
  const tex = useTexture(asset("/images/circuits/backdrop-hall.webp"));
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    scene.background = tex;
    scene.backgroundIntensity = 0.55;
    return () => {
      scene.background = null;
    };
  }, [tex, scene]);
  return null;
}

/** ABS track surface with a piece joint every 0.36 m, tinted by the section colours. */
function TrackMaterial() {
  const tex = useTexture(asset("/textures/track-lane.webp"));
  useMemo(() => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
  }, [tex]);
  return <meshStandardMaterial map={tex} vertexColors roughness={0.6} side={THREE.DoubleSide} />;
}

function FloorMaterial() {
  const tex = useTexture(asset("/textures/floor-carpet.webp"));
  useMemo(() => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    tex.colorSpace = THREE.SRGBColorSpace;
  }, [tex]);
  return <meshStandardMaterial map={tex} color="#5b6170" roughness={0.95} />;
}

function Pillars({ points }: { points: THREE.Vector3[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    points.forEach((p, i) => {
      m.compose(new THREE.Vector3(p.x, p.y / 2, p.z), new THREE.Quaternion(), new THREE.Vector3(1, p.y, 1));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [points]);
  if (!points.length) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, points.length]}>
      <cylinderGeometry args={[0.008, 0.01, 1, 10]} />
      <meshStandardMaterial color="#59606c" metalness={0.7} roughness={0.35} />
    </instancedMesh>
  );
}

const PIT_MODES = new Set<SimState["mode"]>(["break-charge", "pit-charge", "stopped-empty"]);
/** Pit box beside the middle of the front straight, on the outside of the loop. */
const PIT_S = 1.2;
const PIT_OFFSET = 0.32;

function pitPose(geometry: ReturnType<typeof courseGeometry>) {
  const p = geometry.poseAt(PIT_S);
  const pos = toThree(p).addScaledVector(leftNormal(p), -PIT_OFFSET);
  return { pos, heading: p.heading };
}

function Machine({ url, getState, geometry, camMode, glass, equipped, paint, work }: { url: string; getState: () => SimState | null; geometry: ReturnType<typeof courseGeometry>; camMode: CameraMode; glass: boolean; equipped?: Partial<Equipped>; paint?: string; work?: MachineWork }) {
  const pit = useMemo(() => pitPose(geometry), [geometry]);
  const gltf = useGLTF(url);
  const scene = useMemo(() => {
    const s = gltf.scene.clone(true);
    // drop the costly transmission pass when the setting is off (cloned materials, cache untouched)
    s.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.material as THREE.MeshPhysicalMaterial;
      if (!glass && mat && mat.transmission > 0) {
        mesh.material = mat.clone();
        (mesh.material as THREE.MeshPhysicalMaterial).transmission = 0;
      }
    });
    if (equipped) s.position.y += applyPartVisuals(s, equipped, paint).rideHeight;
    return s;
  }, [gltf, glass, equipped, paint]);
  // drilled holes / sanding / paint from the machining bench
  const machining = useRef<MachiningVisual | null>(null);
  useEffect(() => {
    const root = scene.getObjectByName("Machine_001") ?? scene.children[0] ?? scene;
    machining.current = work?.ops.length ? applyMachining(root, work) : null;
    return () => {
      machining.current?.dispose();
      machining.current = null;
    };
  }, [scene, work]);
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

  const pitBlend = useRef(0);
  const wobble = useRef(0);

  useFrame((_, dt) => {
    const st = getState();
    const g = group.current;
    if (!g) return;
    const pose = geometry.poseAt(st?.s ?? 0);
    toThree(pose, tmp.pos);
    // pit: during breaks / charging the machine is carried to the pit box beside the front straight
    const wantPit = st ? PIT_MODES.has(st.mode) : false;
    pitBlend.current = THREE.MathUtils.clamp(pitBlend.current + (wantPit ? 1 : -1) * dt * 0.8, 0, 1);
    const k = THREE.MathUtils.smoothstep(pitBlend.current, 0, 1);
    let heading = pose.heading;
    // attitude straight from the body physics: height above the road, pitch relative to it, outward roll
    let pitch = pose.pitch + (st?.mode === "run" ? st.pitchRel : 0);
    if (st?.mode === "run") tmp.pos.y += st.lift;
    const turn = Math.sign(geometry.poseAt((st?.s ?? 0) + 0.02).heading - pose.heading) || 0;
    if (k > 0) {
      tmp.pos.lerp(pit.pos, k);
      tmp.pos.y += Math.sin(Math.PI * k) * 0.12; // lifted by the pit crew
      const dh = Math.atan2(Math.sin(pit.heading - heading), Math.cos(pit.heading - heading));
      heading += dh * k;
      pitch *= 1 - k;
    }
    // course-out: the machine jumps the wall and rolls until the marshal puts it back
    let roll = (-pose.roll + (st?.mode === "run" ? st.roll * turn : 0)) * (1 - k);
    if (st?.mode === "course-out") {
      wobble.current += dt;
      tmp.pos.y += 0.04 + Math.abs(Math.sin(wobble.current * 6)) * 0.02;
      roll = 0.9 + Math.sin(wobble.current * 5) * 0.2;
    } else wobble.current = 0;
    g.position.copy(tmp.pos);
    g.rotation.set(roll, heading, pitch, "YZX");
    // positions for 3D audio
    spatial.machine = [tmp.pos.x, tmp.pos.y, tmp.pos.z];
    const cf = camera.getWorldDirection(new THREE.Vector3());
    spatial.camera = [camera.position.x, camera.position.y, camera.position.z];
    spatial.forward = [cf.x, cf.y, cf.z];
    spatial.up = [camera.up.x, camera.up.y, camera.up.z];
    spatial.fresh = true;
    const v = st?.v ?? 0;
    spinners.forEach((o) => o.rotateZ((-v / 0.013) * dt));
    machining.current?.update();
    // on-board view: the camera sits at the nose, so the machine itself is hidden
    g.visible = !(camMode === "onboard" && k < 0.5 && st?.mode !== "course-out");
    if (camMode === "onboard" && k < 0.5 && st?.mode !== "course-out") {
      // on-board camera on the nose: looks at the track a little ahead and rolls with banks
      const s = st?.s ?? 0;
      const ahead = geometry.poseAt(s + 0.35);
      tmp.fwd.set(Math.cos(heading) * Math.cos(pitch), Math.sin(pitch), -Math.sin(heading) * Math.cos(pitch));
      tmp.cam.copy(tmp.pos).addScaledVector(tmp.fwd, 0.05).add(new THREE.Vector3(0, 0.028, 0));
      camera.position.lerp(tmp.cam, 1 - Math.exp(-dt * 25));
      toThree(ahead, tmp.look).add(new THREE.Vector3(0, 0.02, 0));
      const up = new THREE.Vector3(0, 1, 0).applyAxisAngle(new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading)), pose.roll);
      camera.up.lerp(up, 1 - Math.exp(-dt * 8));
      camera.lookAt(tmp.look);
    } else if (camMode !== "overview") {
      camera.up.set(0, 1, 0);
      tmp.fwd.set(Math.cos(heading), 0, -Math.sin(heading));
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

function PitBox({ geometry, getState }: { geometry: ReturnType<typeof courseGeometry>; getState: () => SimState | null }) {
  const pit = useMemo(() => pitPose(geometry), [geometry]);
  const led = useRef<THREE.MeshStandardMaterial>(null);
  const t = useRef(0);
  useFrame((_, dt) => {
    t.current += dt;
    const mode = getState()?.mode;
    const charging = mode === "break-charge" || mode === "pit-charge";
    if (led.current) {
      led.current.emissiveIntensity = charging ? 2.5 + Math.sin(t.current * 4) * 1.5 : mode === "stopped-empty" ? 1.2 : 0.25;
      led.current.emissive.set(mode === "stopped-empty" ? "#ff5a3c" : "#3b8bff");
    }
  });
  return (
    <group position={pit.pos} rotation={[0, pit.heading, 0]}>
      <mesh position={[0, 0.003, 0]}>
        <boxGeometry args={[0.34, 0.006, 0.2]} />
        <meshStandardMaterial color="#2a2f38" metalness={0.8} roughness={0.35} />
      </mesh>
      {/* stripe marking the pit box */}
      <mesh position={[0, 0.0065, 0.098]}>
        <boxGeometry args={[0.34, 0.001, 0.006]} />
        <meshStandardMaterial color="#e8b800" />
      </mesh>
      <mesh position={[0, 0.0065, -0.098]}>
        <boxGeometry args={[0.34, 0.001, 0.006]} />
        <meshStandardMaterial color="#e8b800" />
      </mesh>
      {/* charger unit */}
      <group position={[0, 0, 0.15]}>
        <mesh position={[0, 0.03, 0]}>
          <boxGeometry args={[0.09, 0.06, 0.05]} />
          <meshStandardMaterial color="#14171d" metalness={0.6} roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.045, -0.026]}>
          <boxGeometry args={[0.07, 0.008, 0.002]} />
          <meshStandardMaterial ref={led} color="#1b3a7a" emissive="#3b8bff" emissiveIntensity={0.3} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
function OverviewCamera({ geometry, active }: { geometry: ReturnType<typeof courseGeometry>; active: boolean }) {
  const { camera, size: view } = useThree();
  const aspect = view.width / Math.max(1, view.height);
  const target = useMemo(() => {
    const box = new THREE.Box3();
    const v = new THREE.Vector3();
    for (let i = 0; i < 200; i++) box.expandByPoint(toThree(geometry.poseAt((i / 200) * geometry.lapLength), v));
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    // portrait screens need more distance so the whole loop fits horizontally
    const d = Math.max(size.x, size.z) * (aspect < 1 ? Math.min(2.8, 1.35 / aspect) : 1.1);
    return { c, pos: new THREE.Vector3(c.x + d * 0.2, c.y + d * 0.72, c.z + d * 0.95) };
  }, [geometry, aspect]);
  useFrame((_, dt) => {
    if (!active) return;
    camera.position.lerp(target.pos, 1 - Math.exp(-dt * 3));
    camera.lookAt(target.c);
  });
  return null;
}

export interface RaceGraphics {
  maxDpr: number;
  shadows: boolean;
  reflections: number;
  antialias: boolean;
  glassTransmission: boolean;
  adaptive: boolean;
  fpsLimit: number;
}

function FpsProbe({ onFps }: { onFps: (fps: number) => void }) {
  const acc = useRef({ t: 0, n: 0 });
  useFrame((_, dt) => {
    acc.current.t += dt;
    acc.current.n += 1;
    if (acc.current.t >= 1) {
      onFps(Math.round(acc.current.n / acc.current.t));
      acc.current = { t: 0, n: 0 };
    }
  });
  return null;
}

export type CameraMode = "chase" | "onboard" | "overview";

export default function RaceView({ course, getState, modelUrl, camMode, graphics, onFps, equipped, paint, work }: { course: Course; getState: () => SimState | null; modelUrl: string; camMode: CameraMode; graphics: RaceGraphics; onFps?: (fps: number) => void; equipped?: Partial<Equipped>; paint?: string; work?: MachineWork }) {
  const [dpr, setDpr] = useState(graphics.maxDpr);
  useEffect(() => setDpr(graphics.maxDpr), [graphics.maxDpr]);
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
    <Canvas key={graphics.antialias ? "aa" : "noaa"} dpr={[1, dpr]} camera={{ position: [1.5, 2.5, 3], fov: 45, near: 0.01, far: 60 }} gl={{ antialias: graphics.antialias, toneMapping: THREE.AgXToneMapping }}>
      <FrameLimiter fps={graphics.fpsLimit} />
      {graphics.adaptive && <PerformanceMonitor onDecline={() => setDpr((d) => Math.max(1, d - 0.5))} />}
      {onFps && <FpsProbe onFps={onFps} />}
      <Suspense fallback={<color attach="background" args={["#0a0c11"]} />}>
        <HallBackdrop />
      </Suspense>
      <fog attach="fog" args={["#0a0c11", 8, 24]} />
      <Environment resolution={graphics.reflections} frames={1} environmentIntensity={1.1}>
        <Lightformer form="rect" intensity={2.2} position={[0, 3, 0]} rotation-x={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[-4, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 1, 1]} color="#6fa2ff" />
        <Lightformer form="rect" intensity={1} position={[4, 1, -2]} rotation-y={-Math.PI / 2} scale={[6, 1, 1]} />
      </Environment>
      <hemisphereLight args={["#bcd3ff", "#101216", 0.6]} />
      <directionalLight position={[3, 5, 2]} intensity={1.4} />
      <mesh geometry={track.roadGeo}>
        <Suspense fallback={<meshStandardMaterial vertexColors roughness={0.6} side={THREE.DoubleSide} />}>
          <TrackMaterial />
        </Suspense>
      </mesh>
      <Pillars points={track.pillars} />
      <mesh geometry={track.wallL}>
        <meshStandardMaterial color="#e8ecf2" roughness={0.45} side={THREE.DoubleSide} />
      </mesh>
      <mesh geometry={track.wallR}>
        <meshStandardMaterial color="#2f6bff" roughness={0.4} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]}>
        <planeGeometry args={[40, 40]} />
        <Suspense fallback={<meshStandardMaterial color="#14171d" roughness={0.9} />}>
          <FloorMaterial />
        </Suspense>
      </mesh>
      {graphics.shadows && <ContactShadows position={[0, 0.0008, 0]} scale={12} blur={1.5} opacity={0.5} far={0.3} resolution={512} />}
      <Suspense fallback={null}>
        <Machine url={modelUrl} getState={getState} geometry={track.geometry} camMode={camMode} glass={graphics.glassTransmission} equipped={equipped} paint={paint} work={work} />
      </Suspense>
      <PitBox geometry={track.geometry} getState={getState} />
      <OverviewCamera geometry={track.geometry} active={camMode === "overview"} />
    </Canvas>
  );
}
