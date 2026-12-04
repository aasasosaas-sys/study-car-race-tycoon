"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, PerformanceMonitor, useGLTF, useTexture } from "@react-three/drei";
import { asset } from "@/lib/assetPath";
import * as THREE from "three";
import { courseGeometry, type CourseGeometry, type Pose, type Section } from "@/game/circuits/geometry";
import type { Course } from "@/game/circuits/course";
import type { SimState } from "@/game/simulation/run";
import FrameLimiter from "@/components/three/FrameLimiter";
import Venue from "@/components/race/Venue";
import MotorSwap from "@/three/machines/MotorSwap";
import { machineMotion } from "@/three/machines/motion";
import PropModel from "@/three/props/PropModel";
import AssetBoundary from "@/components/three/AssetBoundary";
import Staged from "@/components/three/Staged";
import CachedContactShadows, { useDynamicShadowCaster } from "@/components/three/CachedContactShadows";
import type { ChargerSpec } from "@/game/pit/chargers";
import { applyPartVisuals } from "@/three/machines/partVisuals";
import { applyMachining, type MachiningVisual } from "@/three/machines/machiningVisuals";
import type { MachineWork } from "@/game/custom/machining";
import { spatial } from "@/audio/spatial";
import type { Equipped } from "@/game/parts/build";

const LANE_WIDTH = 0.115;
const WALL_HEIGHT = 0.045;
const WALL_THICK = 0.006;
/** thickness of the track's base plate: the track stands on the floor instead of being sunk into it */
export const TRACK_BASE = 0.008;
const SLAB_HALF = LANE_WIDTH / 2 + WALL_THICK + 0.004;

export type TrackGeometry = CourseGeometry & {
  /** how far the drawn track is raised above the course height at s (base plate, plus the low edge of a bank) */
  lift: (s: number) => number;
};

/**
 * The course as drawn: raised by the base plate, and on banks by as much as the tilt drops the low edge,
 * so no part of the track goes into the floor. Only for drawing; the simulation keeps the course heights.
 */
function raised(g: CourseGeometry): TrackGeometry {
  const up = (roll: number) => TRACK_BASE + SLAB_HALF * Math.abs(Math.sin(roll));
  return {
    ...g,
    lift: (s) => up(g.poseAt(s).roll),
    poseAt: (s) => {
      const p = g.poseAt(s);
      return { ...p, z: p.z + up(p.roll) };
    },
  };
}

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

/**
 * Lane cross-section, left (+) to right (−): [lateral offset, shade]. The shade darkens the lane where it
 * meets the walls (the corner gets less light, like real moulded track).
 */
const ROAD_PROFILE: [number, number][] = [
  [1, 0.42],
  [0.975, 0.68],
  [0.9, 0.88],
  [0.78, 1],
  [-0.78, 1],
  [-0.9, 0.88],
  [-0.975, 0.68],
  [-1, 0.42],
];

export function buildTrack(course: Course) {
  const g = raised(courseGeometry(course));
  const n = Math.ceil(g.lapLength / 0.01);
  const frames: { c: THREE.Vector3; l: THREE.Vector3; tilt: number; s: number }[] = [];
  const col = new THREE.Color();
  const pillars: THREE.Vector3[] = [];
  const skip: boolean[] = [];
  const half = LANE_WIDTH / 2;
  let nextPillar = 0;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * g.lapLength;
    const pose = g.poseAt(s);
    const c = toThree(pose);
    const l = leftNormal(pose);
    const tilt = Math.sin(pose.roll); // banked: left (inside) edge down, right edge up
    frames.push({ c, l, tilt, s });
    // supports under raised track (bridges, jump ramps, hills, banks): the post's cradle meets the underside of the
    // base plate at the lane centre (lower by the slope over the cradle's radius, so it never shows through)
    const under = c.y - TRACK_BASE - 0.022 * Math.abs(Math.tan(pose.pitch));
    if (s >= nextPillar && under > 0.025) {
      pillars.push(new THREE.Vector3(c.x, under, c.z));
      nextPillar = s + 0.2;
    }
    skip.push(!!sectionAt(g.sections, s + 0.5 * (g.lapLength / n))?.air);
  }
  /**
   * Sweep a cross-section along the lap. profile = [lateral offset (left +), height, v, shade?] points;
   * u runs along the track (one texture tile per 0.36 m piece), v is given per profile point.
   * A repeated point makes a hard edge (the faces on either side no longer share those vertices' normals).
   * With a shade (or a colour along the lap) the geometry gets vertex colours.
   */
  const sweep = (profile: [number, number, number, number?][], opts: { across?: boolean; color?: (s: number, out: THREE.Color) => THREE.Color } = {}) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const colors: number[] = [];
    const seam: number[] = [];
    const shaded = opts.color || profile.some((p) => p[3] !== undefined);
    const m = profile.length;
    for (const f of frames) {
      if (opts.color) opts.color(f.s, col);
      else col.setRGB(1, 1, 1);
      for (const [lat, h, v, shade = 1] of profile) {
        pos.push(f.c.x + f.l.x * lat, f.c.y - lat * f.tilt + h, f.c.z + f.l.z * lat);
        if (opts.across) uv.push(v, f.s / 0.36);
        else uv.push(f.s / 0.36, v);
        if (shaded) colors.push(col.r * shade, col.g * shade, col.b * shade);
        seam.push(f.s / 0.36);
      }
    }
    // a repeated point (hard edge) leaves a zero-width strip: no triangles for it
    const hard = profile.map((p, j) => j < m - 1 && p[0] === profile[j + 1][0] && p[1] === profile[j + 1][1]);
    const ix: number[] = [];
    for (let i = 0; i < n; i++) {
      if (skip[i]) continue;
      const k = i * m;
      for (let j = 0; j < m - 1; j++) if (!hard[j]) ix.push(k + j, k + j + m, k + j + 1, k + j + 1, k + j + m, k + j + m + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    if (shaded) geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.setAttribute("seam", new THREE.Float32BufferAttribute(seam, 1));
    geo.setIndex(ix);
    geo.computeVertexNormals();
    return geo;
  };
  // the lane: texture across the width (u) and one tile per piece along it, section colours × wall shading
  const roadGeo = sweep(
    ROAD_PROFILE.map(([k, shade]) => [k * half, 0.0005, (1 - k) / 2, shade]),
    { across: true, color: (s, out) => roadColor(g.sections, s, out) },
  );
  const T = WALL_THICK;
  const H = WALL_HEIGHT;
  // inner face (darker at its foot), flat top, outer face; hard edges between them
  const wall = (side: 1 | -1) =>
    sweep([
      [side * half, 0, 0, 0.62],
      [side * half, H * 0.3, 0.3, 0.9],
      [side * half, H, 1, 1],
      [side * half, H, 1, 1],
      [side * (half + T), H, 1, 1],
      [side * (half + T), H, 1, 1],
      [side * (half + T), 0, 0, 0.75],
    ]);
  // rounded-looking rim on top of each wall (slightly wider, lighter plastic)
  const rim = (side: 1 | -1) =>
    sweep([
      [side * (half - 0.0012), H - 0.001, 0],
      [side * (half - 0.0012), H + 0.0015, 0.3],
      [side * (half + T * 0.5), H + 0.0028, 0.5],
      [side * (half + T + 0.0012), H + 0.0015, 0.7],
      [side * (half + T + 0.0012), H - 0.001, 1],
    ]);
  // the track's own thickness: the base plate under the lane (no more paper-thin strip on bridges)
  const slab = sweep([
    [SLAB_HALF, 0.0002, 0],
    [SLAB_HALF, -TRACK_BASE, 0.2],
    [-SLAB_HALF, -TRACK_BASE, 0.8],
    [-SLAB_HALF, 0.0002, 1],
  ]);
  // no pillar may stand on a lower part of the track (the crossover under a lane-change bridge)
  const below: THREE.Vector3[] = [];
  for (let i = 0; i < 600; i++) below.push(toThree(g.poseAt((i / 600) * g.lapLength)));
  const clear = pillars.filter((p) => !below.some((q) => q.y < p.y - 0.03 && Math.hypot(q.x - p.x, q.z - p.z) < LANE_WIDTH));
  return { geometry: g, roadGeo, wallL: wall(1), wallR: wall(-1), rimL: rim(1), rimR: rim(-1), slab, pillars: clear };
}

/** Event-hall photo behind the track (generated asset). */
export function HallBackdrop() {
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

/**
 * Piece joints on the walls, rims and base plate: a thin dark line every 0.36 m (in line with the joint drawn
 * in the lane texture), from the geometry's "seam" attribute (metres / 0.36). Fades out instead of shimmering
 * when the line is thinner than a pixel.
 */
const seamShader = (shader: THREE.WebGLProgramParametersWithUniforms) => {
  shader.vertexShader = shader.vertexShader
    .replace("void main() {", "attribute float seam;\nvarying float vSeam;\nvoid main() {\n  vSeam = seam;");
  shader.fragmentShader = shader.fragmentShader
    .replace("void main() {", "varying float vSeam;\nvoid main() {")
    .replace(
      "#include <color_fragment>",
      `#include <color_fragment>
      {
        float d = abs(fract(vSeam) - 0.5);
        float w = fwidth(vSeam);
        float k = 0.0024;
        float line = (1.0 - smoothstep(k - w * 0.5, k + w * 0.5, d)) * clamp(2.0 * k / max(w, 1e-6), 0.0, 1.0);
        diffuseColor.rgb *= 1.0 - 0.5 * line;
      }`,
    );
};
const seamKey = () => "track-seam";

/** The base plate under the lane (its edge shows outside the walls). */
export function TrackSlab({ track }: { track: ReturnType<typeof buildTrack> }) {
  return (
    <mesh geometry={track.slab}>
      <meshStandardMaterial color="#1c2230" roughness={0.6} metalness={0.2} side={THREE.DoubleSide} onBeforeCompile={seamShader} customProgramCacheKey={seamKey} />
    </mesh>
  );
}

/** ABS track surface with a piece joint every 0.36 m, tinted by the section colours. */
export function TrackMaterial() {
  const tex = useTexture(asset("/textures/track-lane.webp"));
  useMemo(() => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
  }, [tex]);
  return <meshStandardMaterial map={tex} vertexColors roughness={0.48} side={THREE.DoubleSide} />;
}

export function FloorMaterial() {
  const tex = useTexture(asset("/textures/floor-carpet.webp"));
  useMemo(() => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(16, 16);
    tex.colorSpace = THREE.SRGBColorSpace;
  }, [tex]);
  return <meshStandardMaterial map={tex} color="#5b6170" roughness={0.95} />;
}

/** Moulded ABS walls (generated texture, tinted per side) with a lighter rim on top. */
export function TrackWalls({ track }: { track: ReturnType<typeof buildTrack> }) {
  const tex = useTexture(asset("/textures/track-wall.webp"));
  useMemo(() => {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    // square tile over the 45 mm wall height → 8 tiles per 0.36 m piece
    tex.repeat.set(0.36 / 0.045, 1);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
  }, [tex]);
  return (
    <>
      <mesh geometry={track.wallL}>
        <meshStandardMaterial map={tex} vertexColors color="#f1f4f8" roughness={0.42} side={THREE.DoubleSide} onBeforeCompile={seamShader} customProgramCacheKey={seamKey} />
      </mesh>
      <mesh geometry={track.wallR}>
        <meshStandardMaterial map={tex} vertexColors color="#3d78ff" roughness={0.38} side={THREE.DoubleSide} onBeforeCompile={seamShader} customProgramCacheKey={seamKey} />
      </mesh>
      <mesh geometry={track.rimL}>
        <meshStandardMaterial color="#ffffff" roughness={0.3} side={THREE.DoubleSide} onBeforeCompile={seamShader} customProgramCacheKey={seamKey} />
      </mesh>
      <mesh geometry={track.rimR}>
        <meshStandardMaterial color="#8fb3ff" roughness={0.3} side={THREE.DoubleSide} onBeforeCompile={seamShader} customProgramCacheKey={seamKey} />
      </mesh>
    </>
  );
}

/** Track supports: aluminium post with a foot plate and a cradle under the track. */
export function Pillars({ points }: { points: THREE.Vector3[] }) {
  const post = useRef<THREE.InstancedMesh>(null);
  const foot = useRef<THREE.InstancedMesh>(null);
  const cradle = useRef<THREE.InstancedMesh>(null);
  useEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    points.forEach((p, i) => {
      m.compose(new THREE.Vector3(p.x, p.y / 2, p.z), q, new THREE.Vector3(1, p.y, 1));
      post.current?.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(p.x, 0.002, p.z), q, new THREE.Vector3(1, 1, 1));
      foot.current?.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(p.x, p.y - 0.005, p.z), q, new THREE.Vector3(1, 1, 1));
      cradle.current?.setMatrixAt(i, m);
    });
    for (const r of [post, foot, cradle]) if (r.current) r.current.instanceMatrix.needsUpdate = true;
  }, [points]);
  if (!points.length) return null;
  const metal = <meshStandardMaterial color="#8d96a5" metalness={0.85} roughness={0.3} />;
  return (
    <>
      <instancedMesh ref={post} args={[undefined, undefined, points.length]}>
        <cylinderGeometry args={[0.007, 0.009, 1, 12]} />
        {metal}
      </instancedMesh>
      <instancedMesh ref={foot} args={[undefined, undefined, points.length]}>
        <cylinderGeometry args={[0.03, 0.034, 0.004, 20]} />
        <meshStandardMaterial color="#2b313c" metalness={0.5} roughness={0.5} />
      </instancedMesh>
      <instancedMesh ref={cradle} args={[undefined, undefined, points.length]}>
        <cylinderGeometry args={[0.022, 0.012, 0.01, 16]} />
        {metal}
      </instancedMesh>
    </>
  );
}

const PIT_MODES = new Set<SimState["mode"]>(["break-charge", "pit-charge", "stopped-empty"]);
/** Pit box beside the middle of the front straight, on the outside of the loop. */
const PIT_S = 1.2;
const PIT_OFFSET = 0.32;

/** `along` shifts the parking spot along the pit box (two machines park one behind the other). */
function pitPose(geometry: TrackGeometry, along = 0) {
  const p = geometry.poseAt(PIT_S);
  const pos = toThree(p).addScaledVector(leftNormal(p), -PIT_OFFSET);
  pos.y -= geometry.lift(PIT_S); // the pit box stands on the floor, not on the raised track
  pos.x += Math.cos(p.heading) * along;
  pos.z -= Math.sin(p.heading) * along;
  return { pos, heading: p.heading };
}
/** parking spot of each machine when two take turns (relay station) */
const SLOT_ALONG = 0.1;

function Machine({ url, getState, geometry, camMode, glass, equipped, paint, work, index = 0, twin = false, drive, ghost = false }: { url: string; getState: () => SimState | null; geometry: TrackGeometry; camMode: CameraMode; glass: boolean; equipped?: Partial<Equipped>; paint?: string; work?: MachineWork; index?: 0 | 1; twin?: boolean; drive?: { gearRatio: number; tireRadius: number }; ghost?: boolean }) {
  const pit = useMemo(() => pitPose(geometry, twin ? (index === 0 ? -SLOT_ALONG : SLOT_ALONG) : 0), [geometry, twin, index]);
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
    // time-attack ghost: see-through, slightly blue
    if (ghost)
      s.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const tint = (m: THREE.Material) => {
          const c = m.clone() as THREE.MeshStandardMaterial;
          c.transparent = true;
          c.opacity = 0.38;
          c.depthWrite = false;
          if (c.emissive) c.emissive.set("#2a6cff").multiplyScalar(0.35);
          return c;
        };
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map(tint) : tint(mesh.material);
        mesh.renderOrder = 2;
      });
    return s;
  }, [gltf, glass, equipped, paint, ghost]);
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
  useDynamicShadowCaster(group, !ghost);
  // wheels, gears, rollers and dampers move with the simulation
  const motion = useMemo(() => machineMotion(scene), [scene]);
  const { camera } = useThree();
  const tmp = useMemo(() => ({ pos: new THREE.Vector3(), fwd: new THREE.Vector3(), cam: new THREE.Vector3(), look: new THREE.Vector3() }), []);

  const pitBlend = useRef(0);
  // where the machine was last frame on the track, and the course-out flight
  const last = useRef({ pos: new THREE.Vector3(), heading: 0, pitch: 0, roll: 0, v: 0, turn: 0 });
  const crash = useRef({ on: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), spin: new THREE.Vector3(), heading: 0, pitch: 0, roll: 0 });

  useFrame((_, dt) => {
    const raw = getState();
    const g = group.current;
    if (!g) return;
    // relay station: the machine that is not on the track waits (and charges) in its pit slot
    const mine = ghost || (raw?.car ?? 0) === index;
    const st: SimState | null = raw && !mine ? { ...raw, mode: "break-charge", v: 0 } : raw;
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
    let roll = (-pose.roll + (st?.mode === "run" ? st.roll * turn : 0)) * (1 - k);
    // course-out: the machine really leaves the track from where it was — thrown over the wall with its
    // speed, tumbling, bouncing on the floor — until the marshal puts it back (the sim's penalty, 1 s)
    const c = crash.current;
    if (st?.mode === "course-out" && k === 0) {
      if (!c.on) {
        const h = last.current.heading;
        const fwd = new THREE.Vector3(Math.cos(h), 0, -Math.sin(h));
        const left = new THREE.Vector3(-Math.sin(h), 0, -Math.cos(h));
        const v0 = Math.max(0.5, last.current.v);
        c.on = true;
        c.pos.copy(last.current.pos);
        c.heading = h;
        c.pitch = last.current.pitch;
        c.roll = last.current.roll;
        if (st.lastOut === "stall") {
          // could not climb: slides back down and tips over
          c.vel.copy(fwd).multiplyScalar(-0.35).setY(0.15);
          c.spin.set(0, 0, 3);
        } else {
          const side = last.current.turn !== 0 ? -last.current.turn : (st.courseOuts % 2 ? 1 : -1);
          c.vel.copy(fwd).multiplyScalar(v0 * 0.8).addScaledVector(left, side * (0.5 + 0.25 * v0)).setY(0.6 + 0.12 * v0);
          c.spin.set(side * -(7 + v0 * 2), side * 3, 2 + v0);
        }
      }
      c.vel.y -= 9.8 * dt;
      c.pos.addScaledVector(c.vel, dt);
      if (c.pos.y < 0.004) {
        // hits the hall floor: bounce, scrub speed and spin
        c.pos.y = 0.004;
        c.vel.y = Math.abs(c.vel.y) * 0.3;
        c.vel.x *= 0.55;
        c.vel.z *= 0.55;
        c.spin.multiplyScalar(0.5);
      }
      c.roll += c.spin.x * dt;
      c.heading += c.spin.y * dt;
      c.pitch += c.spin.z * dt;
      tmp.pos.copy(c.pos);
      roll = c.roll;
      heading = c.heading;
      pitch = c.pitch;
    } else {
      c.on = false;
      if (st?.mode === "run") last.current = { pos: last.current.pos.copy(tmp.pos), heading, pitch, roll, v: st.v, turn };
    }
    g.position.copy(tmp.pos);
    g.rotation.set(roll, heading, pitch, "YZX");
    if (ghost) {
      g.visible = true;
      motion.step(dt, { v: st?.v ?? 0, gearRatio: drive?.gearRatio ?? 4, tireRadius: drive?.tireRadius ?? 0.013, cornering: st?.mode === "run" ? turn : 0, airborne: !!st?.airborne, lift: st?.mode === "run" ? st.lift : 0, damperLift: st?.damperLift });
      machining.current?.update();
      return;
    }
    if (!mine) {
      g.visible = true;
      machining.current?.update();
      return;
    }
    // positions for 3D audio
    spatial.machine = [tmp.pos.x, tmp.pos.y, tmp.pos.z];
    const cf = camera.getWorldDirection(new THREE.Vector3());
    spatial.camera = [camera.position.x, camera.position.y, camera.position.z];
    spatial.forward = [cf.x, cf.y, cf.z];
    spatial.up = [camera.up.x, camera.up.y, camera.up.z];
    spatial.fresh = true;
    const v = st?.v ?? 0;
    motion.step(dt, { v, gearRatio: drive?.gearRatio ?? 4, tireRadius: drive?.tireRadius ?? 0.013, cornering: st?.mode === "run" ? turn : 0, airborne: !!st?.airborne, lift: st?.mode === "run" ? st.lift : 0, damperLift: st?.damperLift });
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
      <MotorSwap root={scene} />
    </group>
  );
}

/** Pit box: textured deck and the charger in use (its look and lights follow the pit crew's work). */
function PitBox({ geometry, getState, charger }: { geometry: TrackGeometry; getState: () => SimState | null; charger: ChargerSpec }) {
  const pit = useMemo(() => pitPose(geometry), [geometry]);
  const deck = useTexture(asset("/textures/pit-deck.webp"));
  useMemo(() => (deck.colorSpace = THREE.SRGBColorSpace), [deck]);
  const led = useRef<THREE.MeshStandardMaterial>(null);
  const bays = useRef<(THREE.Mesh | null)[]>([]);
  const rings = useRef<(THREE.MeshStandardMaterial | null)[]>([]);
  const t = useRef(0);
  const bayCount = charger.twin ? 0 : charger.slots;
  // its battery bars change length → drawn into the contact shadow every frame
  const box = useRef<THREE.Group>(null);
  useDynamicShadowCaster(box);
  useFrame((_, dt) => {
    t.current += dt;
    const st = getState();
    const mode = st?.mode;
    const charging = mode === "break-charge" || mode === "pit-charge";
    const pulse = 2.5 + Math.sin(t.current * 4) * 1.5;
    if (led.current) {
      led.current.emissiveIntensity = charging ? pulse : mode === "stopped-empty" ? 1.2 : 0.4;
      led.current.emissive.set(mode === "stopped-empty" ? "#ff5a3c" : st?.pitAction === "pack" || st?.pitAction === "car" ? "#ffc53d" : "#3b8bff");
    }
    // battery bays: bay 0 shows the machine's pack, the others each spare's charge (bar length)
    const main = bays.current[0];
    if (main) main.scale.x = Math.max(0.05, st?.soc ?? 1);
    (st?.spareSoc ?? []).forEach((soc, i) => {
      const bar = bays.current[i + 1];
      if (bar) bar.scale.x = Math.max(0.05, soc);
    });
    // relay station: the waiting machine's ring pulses while it charges, green once it is ready
    rings.current.forEach((m, i) => {
      if (!m) return;
      const waiting = st ? st.car !== i : i === 1;
      const idle = st?.idleSoc ?? 1;
      m.emissiveIntensity = waiting && idle < 1 ? pulse : waiting ? 1.5 : 0.6;
      m.emissive.set(waiting && idle >= 0.8 ? "#3dff9a" : "#3b8bff");
    });
  });
  const width = charger.twin ? 0.46 : 0.36;
  return (
    <group ref={box} position={pit.pos} rotation={[0, pit.heading, 0]}>
      <mesh position={[0, 0.003, 0]}>
        <boxGeometry args={[width, 0.006, 0.22]} />
        <meshStandardMaterial color="#20252e" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.0062, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[width - 0.01, 0.21]} />
        <meshStandardMaterial map={deck} roughness={0.8} />
      </mesh>
      {charger.twin &&
        [-SLOT_ALONG, SLOT_ALONG].map((x, i) => (
          <mesh key={i} position={[x, 0.0068, 0]} rotation-x={-Math.PI / 2}>
            <ringGeometry args={[0.07, 0.076, 48]} />
            <meshStandardMaterial
              ref={(m) => {
                rings.current[i] = m;
              }}
              color="#0d2550"
              emissive="#3b8bff"
              emissiveIntensity={1}
              toneMapped={false}
            />
          </mesh>
        ))}
      {/* charger unit behind the deck: the image-to-3D model of the charger in use (primitive stand-in without it) */}
      <group position={[0, 0.006, 0.16]}>
        <PropModel
          id={charger.id}
          rotationY={Math.PI}
          fallback={
            <>
        <mesh position={[0, 0.028, 0]}>
          <boxGeometry args={[charger.twin ? 0.1 : 0.06 + bayCount * 0.05, 0.056, 0.06]} />
          <meshStandardMaterial color="#15181e" metalness={0.6} roughness={0.4} />
        </mesh>
        {Array.from({ length: bayCount }, (_, i) => {
          const x = (i - (bayCount - 1) / 2) * 0.05;
          return (
            <group key={i} position={[x, 0.056, 0]}>
              {/* spare packs sit in their bays (the machine's own pack is in the machine) */}
              {i > 0 &&
                [-0.0075, 0.0075].map((dz) => (
                  <mesh key={dz} position={[0, 0.007, dz]} rotation-z={Math.PI / 2}>
                    <cylinderGeometry args={[0.007, 0.007, 0.05, 12]} />
                    <meshStandardMaterial color="#2e7d4f" metalness={0.4} roughness={0.35} />
                  </mesh>
                ))}
              <mesh
                ref={(m) => {
                  bays.current[i] = m;
                }}
                position={[0, 0.001, -0.026]}
              >
                <boxGeometry args={[0.04, 0.003, 0.004]} />
                <meshStandardMaterial color="#1c6b3a" emissive="#3dff9a" emissiveIntensity={1.6} toneMapped={false} />
              </mesh>
            </group>
          );
        })}
        {/* rapid chargers: heatsink fins */}
        {charger.amps > 3.9 &&
          Array.from({ length: 7 }, (_, i) => (
            <mesh key={i} position={[(i - 3) * 0.009, 0.03, 0.033]}>
              <boxGeometry args={[0.0025, 0.05, 0.012]} />
              <meshStandardMaterial color="#b9c0cb" metalness={0.9} roughness={0.25} />
            </mesh>
          ))}
        {charger.twin && (
          <mesh position={[0, 0.09, 0]}>
            <boxGeometry args={[0.03, 0.07, 0.03]} />
            <meshStandardMaterial color="#15181e" metalness={0.6} roughness={0.4} />
          </mesh>
        )}
            </>
          }
        />
        {/* status light, always in front of the unit */}
        <mesh position={[0, 0.012, -0.05]}>
          <boxGeometry args={[charger.twin ? 0.07 : 0.04 + bayCount * 0.03, 0.012, 0.002]} />
          <meshStandardMaterial ref={led} color="#1b3a7a" emissive="#3b8bff" emissiveIntensity={0.4} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}
function OverviewCamera({ geometry, active }: { geometry: TrackGeometry; active: boolean }) {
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

/** dev only: exposes the renderer for measuring draw calls in the console */
function DevProbe() {
  const get = useThree((s) => s.get);
  useEffect(() => {
    (window as unknown as { __three?: unknown }).__three = get;
  }, [get]);
  return null;
}

export type CameraMode = "chase" | "onboard" | "overview";

/** a recorded run shown see-through beside the player's machine (time attack) */
export interface GhostView {
  key: string;
  modelUrl: string;
  work?: MachineWork;
  getState: () => SimState | null;
  equipped?: Partial<Equipped>;
  paint?: string;
}

export interface RelayMachineView {
  modelUrl: string;
  drive?: { gearRatio: number; tireRadius: number };
  equipped?: Partial<Equipped>;
  paint?: string;
  work?: MachineWork;
}

/**
 * Marks one required asset group as loaded. Placed next to the asset inside the same <Suspense>, so it
 * mounts only once that asset has resolved (or as an <AssetBoundary> fallback when it failed).
 */
function LoadedMark({ id, onLoaded }: { id: string; onLoaded: (id: string) => void }) {
  useEffect(() => onLoaded(id), [id, onLoaded]);
  return null;
}

/**
 * Fires `onReady` once every required asset is in: shaders compiled (async where supported) and two
 * frames actually drawn, so whatever starts on it (a countdown) starts on a picture, not a blank canvas.
 */
function ReadySignal({ required, loaded, onReady }: { required: string[]; loaded: Set<string>; onReady: () => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const fired = useRef(false);
  const all = required.every((id) => loaded.has(id));
  useEffect(() => {
    if (!all || fired.current) return;
    let alive = true;
    let raf = 0;
    const fire = () => {
      let frames = 0;
      const tick = () => {
        if (!alive) return;
        if (++frames >= 2) {
          fired.current = true;
          onReady();
        } else raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    try {
      gl.compileAsync(scene, camera).then(fire, fire);
    } catch {
      fire();
    }
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [all, gl, scene, camera, onReady]);
  return null;
}

export default function RaceView({ course, getState, modelUrl, camMode, graphics, onFps, equipped, paint, work, charger, relay, drive, ghosts, onReady }: { course: Course; getState: () => SimState | null; modelUrl: string; camMode: CameraMode; graphics: RaceGraphics; onFps?: (fps: number) => void; equipped?: Partial<Equipped>; paint?: string; work?: MachineWork; charger: ChargerSpec; relay?: RelayMachineView | null; drive?: { gearRatio: number; tireRadius: number }; ghosts?: GhostView[]; /** called once the track, the machine and every ghost are loaded and drawn */ onReady?: () => void }) {
  const [dpr, setDpr] = useState(graphics.maxDpr);
  useEffect(() => setDpr(graphics.maxDpr), [graphics.maxDpr]);
  const track = useMemo(() => buildTrack(course), [course]);
  // what has to be on screen before onReady: backdrop, road, walls, the machine and each ghost
  const ghostKeys = (ghosts ?? []).map((g) => g.key).join("|");
  const required = useMemo(() => ["backdrop", "road", "walls", "machine", ...(ghostKeys ? ghostKeys.split("|").map((k) => `ghost:${k}`) : [])], [ghostKeys]);
  const [loaded, setLoaded] = useState<Set<string>>(() => new Set());
  const markLoaded = useCallback((id: string) => setLoaded((s) => (s.has(id) ? s : new Set(s).add(id))), []);
  const readyCb = useRef(onReady);
  useEffect(() => {
    readyCb.current = onReady;
  }, [onReady]);
  const fireReady = useCallback(() => readyCb.current?.(), []);
  useEffect(
    () => () => {
      track.roadGeo.dispose();
      track.wallL.dispose();
      track.wallR.dispose();
      track.rimL.dispose();
      track.rimR.dispose();
      track.slab.dispose();
    },
    [track],
  );
  return (
    <Canvas key={graphics.antialias ? "aa" : "noaa"} dpr={[1, dpr]} camera={{ position: [1.5, 2.5, 3], fov: 45, near: 0.01, far: 60 }} gl={{ antialias: graphics.antialias, toneMapping: THREE.AgXToneMapping }}>
      <FrameLimiter fps={graphics.fpsLimit} />
      {graphics.adaptive && <PerformanceMonitor onDecline={() => setDpr((d) => Math.max(1, d - 0.5))} />}
      {onFps && <FpsProbe onFps={onFps} />}
      {process.env.NODE_ENV === "development" && <DevProbe />}
      {onReady && <ReadySignal required={required} loaded={loaded} onReady={fireReady} />}
      <AssetBoundary fallback={<LoadedMark id="backdrop" onLoaded={markLoaded} />}>
        <Suspense fallback={<color attach="background" args={["#0a0c11"]} />}>
          <HallBackdrop />
          <LoadedMark id="backdrop" onLoaded={markLoaded} />
        </Suspense>
      </AssetBoundary>
      <fog attach="fog" args={["#0a0c11", 8, 24]} />
      <Environment resolution={graphics.reflections} frames={1} environmentIntensity={1.1}>
        <Lightformer form="rect" intensity={2.2} position={[0, 3, 0]} rotation-x={Math.PI / 2} scale={[6, 4, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[-4, 1, 2]} rotation-y={Math.PI / 2} scale={[6, 1, 1]} color="#6fa2ff" />
        <Lightformer form="rect" intensity={1} position={[4, 1, -2]} rotation-y={-Math.PI / 2} scale={[6, 1, 1]} />
      </Environment>
      <hemisphereLight args={["#bcd3ff", "#101216", 0.6]} />
      <directionalLight position={[3, 5, 2]} intensity={1.4} />
      <mesh geometry={track.roadGeo}>
        <Suspense fallback={<meshStandardMaterial vertexColors roughness={0.48} side={THREE.DoubleSide} />}>
          <TrackMaterial />
          <LoadedMark id="road" onLoaded={markLoaded} />
        </Suspense>
      </mesh>
      <Pillars points={track.pillars} />
      <AssetBoundary fallback={<LoadedMark id="walls" onLoaded={markLoaded} />}>
        <Suspense fallback={null}>
          <TrackWalls track={track} />
          <LoadedMark id="walls" onLoaded={markLoaded} />
        </Suspense>
      </AssetBoundary>
      <TrackSlab track={track} />
      <AssetBoundary>
        <Suspense fallback={null}>
          {/* decoration comes in after the track and machine, compiled off the first frame */}
          <Staged delay={3}>
            <Venue geometry={track.geometry} graphics={graphics} />
          </Staged>
        </Suspense>
      </AssetBoundary>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.002, 0]}>
        <planeGeometry args={[40, 40]} />
        <Suspense fallback={<meshStandardMaterial color="#14171d" roughness={0.9} />}>
          <FloorMaterial />
        </Suspense>
      </mesh>
      {graphics.shadows && <CachedContactShadows position={[0, 0.0008, 0]} scale={12} blur={1.5} opacity={0.5} far={0.3} resolution={512} />}
      <Suspense fallback={null}>
        <Machine url={modelUrl} getState={getState} geometry={track.geometry} camMode={camMode} glass={graphics.glassTransmission} equipped={equipped} paint={paint} work={work} index={0} twin={!!relay} drive={drive} />
        <LoadedMark id="machine" onLoaded={markLoaded} />
      </Suspense>
      {ghosts?.map((gh) => (
        <AssetBoundary key={gh.key} fallback={<LoadedMark id={`ghost:${gh.key}`} onLoaded={markLoaded} />}>
          <Suspense fallback={null}>
            <Machine url={gh.modelUrl} getState={gh.getState} geometry={track.geometry} camMode={camMode} glass={false} equipped={gh.equipped} paint={gh.paint} work={gh.work} index={1} drive={drive} ghost />
            <LoadedMark id={`ghost:${gh.key}`} onLoaded={markLoaded} />
          </Suspense>
        </AssetBoundary>
      ))}
      <Suspense fallback={null}>
        {relay && <Staged delay={8}><Machine url={relay.modelUrl} getState={getState} geometry={track.geometry} camMode={camMode} glass={graphics.glassTransmission} equipped={relay.equipped} paint={relay.paint} work={relay.work} index={1} twin drive={relay.drive} /></Staged>}
      </Suspense>
      <AssetBoundary>
        <Suspense fallback={null}>
          <Staged delay={5}>
            <PitBox geometry={track.geometry} getState={getState} charger={charger} />
          </Staged>
        </Suspense>
      </AssetBoundary>
      <OverviewCamera geometry={track.geometry} active={camMode === "overview"} />
    </Canvas>
  );
}
