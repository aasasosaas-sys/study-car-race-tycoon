"use client";

/**
 * Event-venue dressing around a course: rubber track mat with an LED edge, banner barriers,
 * lighting truss towers with light beams, overhead truss and a start gate.
 * Textures are generated assets (assets/requests/course). Purely visual: no effect on the simulation.
 */
import { useEffect, useMemo, useRef } from "react";
import { useTexture } from "@react-three/drei";
import * as THREE from "three";
import { asset } from "@/lib/assetPath";
import type { courseGeometry } from "@/game/circuits/geometry";
import PropModel from "@/three/props/PropModel";

/** the drawn (raised) course; lift = how far it stands above the course height */
type Geo = ReturnType<typeof courseGeometry> & { lift?: (s: number) => number };

const LANE_HALF = 0.115 / 2;
const MAT_MARGIN = 0.3;
const BARRIER_MARGIN = 0.55;
const BARRIER_H = 0.2;
const TOWER_H = 2.3;
const TOWER_W = 0.16;

function toThree(p: { x: number; y: number; z: number }, out = new THREE.Vector3()) {
  return out.set(p.x, p.z, -p.y);
}

function useRepeatTexture(path: string, repeatX = 1, repeatY = 1) {
  const tex = useTexture(asset(path));
  return useMemo(() => {
    const t = tex.clone();
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeatX, repeatY);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  }, [tex, repeatX, repeatY]);
}

function bounds(geometry: Geo) {
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  for (let i = 0; i < 400; i++) box.expandByPoint(toThree(geometry.poseAt((i / 400) * geometry.lapLength), v));
  return box;
}

function Mat({ box }: { box: THREE.Box3 }) {
  const w = box.max.x - box.min.x + MAT_MARGIN * 2;
  const d = box.max.z - box.min.z + MAT_MARGIN * 2;
  const cx = (box.max.x + box.min.x) / 2;
  const cz = (box.max.z + box.min.z) / 2;
  const tex = useRepeatTexture("/textures/track-mat.webp", w / 0.7, d / 0.7);
  const led = (
    <meshStandardMaterial color="#1aa8ff" emissive="#33c8ff" emissiveIntensity={2.2} toneMapped={false} />
  );
  return (
    <group position={[cx, 0, cz]}>
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.0012, 0]} receiveShadow>
        <planeGeometry args={[w, d]} />
        <meshStandardMaterial map={tex} roughness={0.85} metalness={0.05} />
      </mesh>
      {[
        [0, d / 2, w, 0.008],
        [0, -d / 2, w, 0.008],
        [w / 2, 0, 0.008, d],
        [-w / 2, 0, 0.008, d],
      ].map(([x, z, sx, sz], i) => (
        <mesh key={i} position={[x, 0.001, z]}>
          <boxGeometry args={[sx, 0.004, sz]} />
          {led}
        </mesh>
      ))}
    </group>
  );
}

/** Banner panels on all four sides, facing the track. */
function Barriers({ box }: { box: THREE.Box3 }) {
  const banners = [useRepeatTexture("/textures/banner-a.webp"), useRepeatTexture("/textures/banner-b.webp"), useRepeatTexture("/textures/banner-c.webp")];
  const mats = useMemo(() => {
    const frame = new THREE.MeshStandardMaterial({ color: "#20252f", metalness: 0.6, roughness: 0.4 });
    return banners.map((b) => {
      const face = new THREE.MeshStandardMaterial({ map: b, roughness: 0.55, emissive: "#ffffff", emissiveMap: b, emissiveIntensity: 0.25 });
      // box faces: +x, -x, +y, -y, +z (front, toward the track), -z
      return [frame, frame, frame, frame, face, face];
    });
  }, [banners]);
  useEffect(() => () => mats.forEach((m) => m.forEach((x) => x.dispose())), [mats]);
  const panels = useMemo(() => {
    const out: { pos: [number, number, number]; rotY: number; w: number; k: number }[] = [];
    const x0 = box.min.x - BARRIER_MARGIN;
    const x1 = box.max.x + BARRIER_MARGIN;
    const z0 = box.min.z - BARRIER_MARGIN;
    const z1 = box.max.z + BARRIER_MARGIN;
    // each side: start, end, rotation so local +z points into the venue
    const sides: [THREE.Vector2, THREE.Vector2, number][] = [
      [new THREE.Vector2(x0, z0), new THREE.Vector2(x1, z0), 0],
      [new THREE.Vector2(x1, z1), new THREE.Vector2(x0, z1), Math.PI],
      [new THREE.Vector2(x0, z1), new THREE.Vector2(x0, z0), Math.PI / 2],
      [new THREE.Vector2(x1, z0), new THREE.Vector2(x1, z1), -Math.PI / 2],
    ];
    let k = 0;
    for (const [a, b, rotY] of sides) {
      const len = a.distanceTo(b);
      const count = Math.max(1, Math.round(len / 0.8));
      const w = len / count;
      for (let i = 0; i < count; i++) {
        const t = (i + 0.5) / count;
        out.push({ pos: [a.x + (b.x - a.x) * t, BARRIER_H / 2, a.y + (b.y - a.y) * t], rotY, w: w - 0.01, k: k++ % 3 });
      }
    }
    return out;
  }, [box]);
  return (
    <group>
      {panels.map((p, i) => (
        <mesh key={i} position={p.pos} rotation-y={p.rotY} material={mats[p.k]}>
          <boxGeometry args={[p.w, BARRIER_H, 0.012]} />
        </mesh>
      ))}
    </group>
  );
}

/** All truss bars (towers + overhead beams) as one instanced mesh; lamp heads and light beams. */
function Trusses({ box }: { box: THREE.Box3 }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const { bars, lamps } = useMemo(() => {
    const bars: { a: THREE.Vector3; b: THREE.Vector3 }[] = [];
    const lamps: { pos: THREE.Vector3; target: THREE.Vector3 }[] = [];
    const m = BARRIER_MARGIN + 0.35;
    const corners = [
      new THREE.Vector3(box.min.x - m, 0, box.min.z - m),
      new THREE.Vector3(box.max.x + m, 0, box.min.z - m),
      new THREE.Vector3(box.max.x + m, 0, box.max.z + m),
      new THREE.Vector3(box.min.x - m, 0, box.max.z + m),
    ];
    const center = box.getCenter(new THREE.Vector3()).setY(0);
    const h = TOWER_W / 2;
    const offs = [new THREE.Vector3(-h, 0, -h), new THREE.Vector3(h, 0, -h), new THREE.Vector3(h, 0, h), new THREE.Vector3(-h, 0, h)];
    for (const c of corners) {
      // four chords
      for (const o of offs) bars.push({ a: c.clone().add(o), b: c.clone().add(o).setY(TOWER_H) });
      // rungs + diagonals every 0.3 m
      for (let y = 0.15; y < TOWER_H; y += 0.3) {
        for (let j = 0; j < 4; j++) {
          const p = c.clone().add(offs[j]).setY(y);
          const q = c.clone().add(offs[(j + 1) % 4]).setY(y);
          bars.push({ a: p, b: q });
          bars.push({ a: p, b: q.clone().setY(Math.min(TOWER_H, y + 0.3)) });
        }
      }
      // two lamps per tower, aimed at the track
      for (const dy of [0.1, -0.15]) {
        const pos = c.clone().setY(TOWER_H + dy).lerp(center.clone().setY(TOWER_H + dy), 0.05);
        const target = center.clone().lerp(c, dy > 0 ? 0.15 : 0.45);
        lamps.push({ pos, target });
      }
    }
    // overhead beams between neighbouring towers (two chords + rungs)
    for (let i = 0; i < 4; i++) {
      const a = corners[i];
      const b = corners[(i + 1) % 4];
      const dir = b.clone().sub(a).normalize();
      const side = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(h);
      for (const y of [TOWER_H - 0.02, TOWER_H - TOWER_W]) {
        bars.push({ a: a.clone().add(side).setY(y), b: b.clone().add(side).setY(y) });
        bars.push({ a: a.clone().sub(side).setY(y), b: b.clone().sub(side).setY(y) });
      }
      const len = a.distanceTo(b);
      for (let t = 0.3; t < len; t += 0.3) {
        const p = a.clone().addScaledVector(dir, t);
        bars.push({ a: p.clone().add(side).setY(TOWER_H - 0.02), b: p.clone().sub(side).setY(TOWER_H - TOWER_W) });
      }
    }
    return { bars, lamps };
  }, [box]);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const up = new THREE.Vector3(0, 1, 0);
    bars.forEach(({ a, b }, i) => {
      const d = b.clone().sub(a);
      const len = d.length();
      const q = new THREE.Quaternion().setFromUnitVectors(up, d.normalize());
      m.compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, len, 1));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [bars]);
  return (
    <group>
      <instancedMesh ref={ref} args={[undefined, undefined, bars.length]}>
        <cylinderGeometry args={[0.006, 0.006, 1, 6]} />
        <meshStandardMaterial color="#aab2bf" metalness={0.9} roughness={0.3} />
      </instancedMesh>
      {lamps.map((l, i) => (
        <Lamp key={i} pos={l.pos} target={l.target} />
      ))}
    </group>
  );
}

function Lamp({ pos, target }: { pos: THREE.Vector3; target: THREE.Vector3 }) {
  const { q, beamPos, len } = useMemo(() => {
    const dir = target.clone().sub(pos);
    const len = dir.length() * 0.92;
    dir.normalize();
    // cone tip (+y) at the lamp, wide end toward the target
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
    return { q, beamPos: pos.clone().addScaledVector(dir, len / 2), len };
  }, [pos, target]);
  return (
    <>
      <group position={pos} quaternion={q}>
        <mesh position={[0, 0.03, 0]}>
          <cylinderGeometry args={[0.05, 0.06, 0.1, 16]} />
          <meshStandardMaterial color="#15181e" metalness={0.7} roughness={0.35} />
        </mesh>
        <mesh position={[0, -0.021, 0]} rotation-x={Math.PI / 2}>
          <circleGeometry args={[0.05, 20]} />
          <meshBasicMaterial color="#e8f2ff" toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <mesh position={beamPos} quaternion={q} renderOrder={5}>
        <coneGeometry args={[0.32, len, 24, 1, true]} />
        <meshBasicMaterial color="#9cc4ff" transparent opacity={0.032} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} fog={false} />
      </mesh>
    </>
  );
}

/** Start/finish gate over the start line. */
function StartGate({ geometry }: { geometry: Geo }) {
  const banner = useRepeatTexture("/textures/gate-banner.webp");
  const pose = geometry.poseAt(0);
  const c = toThree(pose);
  const span = LANE_HALF + 0.12;
  const top = 0.34;
  const mats = useMemo(() => {
    const frame = new THREE.MeshStandardMaterial({ color: "#2a303b", metalness: 0.8, roughness: 0.3 });
    const face = new THREE.MeshStandardMaterial({ map: banner, emissive: "#ffffff", emissiveMap: banner, emissiveIntensity: 0.5, roughness: 0.4 });
    return [face, face, frame, frame, frame, frame];
  }, [banner]);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  return (
    <group position={c} rotation-y={pose.heading}>
      {[-1, 1].map((s) => (
        <mesh key={s} position={[0, top / 2, s * span]}>
          <boxGeometry args={[0.014, top, 0.014]} />
          <meshStandardMaterial color="#2a303b" metalness={0.8} roughness={0.3} />
        </mesh>
      ))}
      <mesh position={[0, top + 0.025, 0]} material={mats}>
        <boxGeometry args={[0.022, 0.05, span * 2 + 0.03]} />
      </mesh>
      <mesh position={[0, top - 0.003, 0]}>
        <boxGeometry args={[0.024, 0.004, span * 2]} />
        <meshStandardMaterial color="#5fd0ff" emissive="#5fd0ff" emissiveIntensity={3} toneMapped={false} />
      </mesh>
    </group>
  );
}

/** Gate model (image-to-3D) over the start line; the procedural gate stands in without it. */
function StartGateModel({ geometry }: { geometry: Geo }) {
  const pose = geometry.poseAt(0);
  const c = toThree(pose);
  c.y -= geometry.lift?.(0) ?? 0; // the gate's feet stand on the floor beside the raised track
  return (
    <group position={c} rotation-y={pose.heading}>
      {/* the model's width runs along its x, its front toward +z: turn it across the track, facing the oncoming machines */}
      <PropModel id="start-gate" rotationY={-Math.PI / 2} fallback={<StartGate geometry={{ ...geometry, poseAt: () => ({ ...pose, x: 0, y: 0, z: 0, heading: 0 }) } as Geo} />} />
    </group>
  );
}

/** Lap tower beside the start line and tool carts in the venue corners. */
function Props({ geometry, box }: { geometry: Geo; box: THREE.Box3 }) {
  const pose = geometry.poseAt(0.45);
  const c = toThree(pose);
  const left = new THREE.Vector3(-Math.sin(pose.heading), 0, -Math.cos(pose.heading));
  const tower = c.clone().addScaledVector(left, -0.24).setY(0);
  const m = BARRIER_MARGIN - 0.18;
  const corners: [number, number][] = [
    [box.min.x - m, box.min.z - m],
    [box.max.x + m, box.max.z + m],
  ];
  const center = box.getCenter(new THREE.Vector3());
  return (
    <group>
      <group position={tower}>
        <PropModel id="lap-tower" rotationY={Math.atan2(center.x - tower.x, center.z - tower.z)} />
      </group>
      {corners.map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <PropModel id="tool-cart" rotationY={Math.atan2(center.x - x, center.z - z)} />
        </group>
      ))}
    </group>
  );
}

export default function Venue({ geometry }: { geometry: Geo; graphics?: unknown }) {
  const box = useMemo(() => bounds(geometry), [geometry]);
  return (
    <group>
      <Mat box={box} />
      <Barriers box={box} />
      <Trusses box={box} />
      <StartGateModel geometry={geometry} />
      <Props geometry={geometry} box={box} />
    </group>
  );
}
