"use client";

import Link from "next/link";
import { asset } from "@/lib/assetPath";
import { applyPartVisuals } from "@/three/machines/partVisuals";
import { useGame } from "@/stores/gameStore";
import { fitEquipment } from "@/game/parts/compat";
import type { Equipped } from "@/game/parts/build";
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  Environment,
  Lightformer,
  OrbitControls,
  PerformanceMonitor,
  useGLTF,
  useTexture,
  useProgress,
} from "@react-three/drei";
import * as THREE from "three";
import {
  LOD_LABELS,
  MACHINE_MODELS,
  PAINT_SWATCHES,
  type LodLevel,
  type MachineMetadata,
  type PartMeta,
} from "@/three/machines/catalog";
import { useGraphics } from "@/stores/settingsStore";
import FrameLimiter from "@/components/three/FrameLimiter";
import MotorSwap from "@/three/machines/MotorSwap";
import { machineMotion } from "@/three/machines/motion";
import LoadingScreen from "@/components/ui/LoadingScreen";
import PartsSwapPanel from "@/components/garage/PartsSwapPanel";
import { machineModelId } from "@/game/machines/lineup";
import { ULTRA_ENABLED } from "@/lib/features";

const ROOT_NAME = "Machine_001";
const HIDEABLE = ["Body", "Aero_Parts", "Rear_Wing", "Fasteners"] as const;

/** Walk up to the top-level part (direct child of the machine root). */
function topLevelPart(obj: THREE.Object3D): THREE.Object3D | null {
  let cur: THREE.Object3D | null = obj;
  while (cur && cur.parent && cur.parent.name !== ROOT_NAME) cur = cur.parent;
  return cur && cur.parent ? cur : null;
}

function forEachMaterial(obj: THREE.Object3D, fn: (m: THREE.MeshStandardMaterial) => void) {
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    mats.forEach((m) => fn(m as THREE.MeshStandardMaterial));
  });
}

interface ModelProps {
  url: string;
  paint: string;
  paintMaterial: string;
  spin: boolean;
  hidden: Record<string, boolean>;
  selected: string | null;
  onSelect: (name: string | null) => void;
  glass: boolean;
  /** Equipped parts to show on the model (tyres, rollers, motor colour, plates, brake, dampers) */
  equipped: Partial<Equipped> | null;
}

export function MachineModel({ url, paint, paintMaterial, spin, hidden, selected, onSelect, glass, equipped }: ModelProps) {
  const gltf = useGLTF(url);
  // Clone so paint/highlight edits never leak into the shared loader cache.
  const scene = useMemo(() => {
    const s = gltf.scene.clone(true);
    s.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.material = Array.isArray(mesh.material) ? mesh.material.map((m) => m.clone()) : mesh.material.clone();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        // see-through canopy only when the graphics setting allows the extra transmission pass
        if (!glass) mats.forEach((m) => ((m as THREE.MeshPhysicalMaterial).transmission > 0 ? ((m as THREE.MeshPhysicalMaterial).transmission = 0) : null));
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    });
    const ride = equipped ? applyPartVisuals(s, equipped).rideHeight : 0;
    s.position.y += ride;
    return s;
  }, [gltf, glass, equipped]);

  useEffect(
    () => () => {
      forEachMaterial(scene, (m) => m.dispose());
    },
    [scene],
  );

  // paint
  useEffect(() => {
    forEachMaterial(scene, (m) => {
      if (m.name !== paintMaterial) return;
      if (!m.userData.baseColor) m.userData.baseColor = m.color.clone();
      if (paint) m.color.set(paint);
      else m.color.copy(m.userData.baseColor);
    });
  }, [scene, paint, paintMaterial]);

  // part visibility
  useEffect(() => {
    scene.traverse((o) => {
      if (o.parent?.name === ROOT_NAME) o.visible = !hidden[o.name];
    });
  }, [scene, hidden]);

  // selection highlight
  useEffect(() => {
    const touched: THREE.MeshStandardMaterial[] = [];
    if (selected) {
      const part = scene.getObjectByName(selected);
      if (part) {
        forEachMaterial(part, (m) => {
          if (!m.userData.baseEmissive) m.userData.baseEmissive = { c: m.emissive.clone(), i: m.emissiveIntensity };
          m.emissive.set("#2f6bff");
          m.emissiveIntensity = 0.35;
          touched.push(m);
        });
      }
    }
    return () => {
      touched.forEach((m) => {
        const b = m.userData.baseEmissive;
        if (b) {
          m.emissive.copy(b.c);
          m.emissiveIntensity = b.i;
        }
      });
    };
  }, [scene, selected]);

  // the spin demo turns wheels, gears and rollers in slow motion (slow enough that the gear teeth can be
  // followed by eye, motion.ts) and gives the dampers a little bounce now and then
  const motion = useMemo(() => machineMotion(scene), [scene]);
  const tick = useRef(0);
  useFrame((_, dt) => {
    if (!spin) return;
    tick.current += dt;
    const hop = tick.current % 3 < 0.25;
    motion.step(dt, { v: 0.05, gearRatio: 4, tireRadius: 0.013, cornering: 1, airborne: hop, lift: hop ? 0.004 : 0 });
  });

  return (
    <>
      <primitive
        object={scene}
        onPointerDown={(e: { stopPropagation: () => void; object: THREE.Object3D }) => {
          e.stopPropagation();
          const part = topLevelPart(e.object);
          onSelect(part ? part.name : null);
        }}
      />
      <MotorSwap root={scene} />
    </>
  );
}

/** DOM overlay (outside the Canvas) showing GLB/texture loading progress. */
function LoadingOverlay() {
  const { active, progress } = useProgress();
  if (!active) return null;
  return <LoadingScreen overlay progress={progress} label="マシンを読み込み中" />;
}

/** Generated garage photo behind the machine. */
function GarageBackdrop() {
  const tex = useTexture(asset("/images/garage/backdrop-garage.webp"));
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    tex.colorSpace = THREE.SRGBColorSpace;
    scene.background = tex;
    scene.backgroundIntensity = 0.5;
    return () => {
      scene.background = null;
    };
  }, [tex, scene]);
  return null;
}

class ModelErrorBoundary extends Component<{ children: ReactNode; onError: (msg: string) => void; resetKey: string }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err: Error) {
    this.props.onError(err.message || "読み込みに失敗しました");
  }
  componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.failed) this.setState({ failed: false });
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Stats({ onStats }: { onStats: (s: { fps: number; calls: number; tris: number }) => void }) {
  const { gl } = useThree();
  const acc = useRef({ t: 0, n: 0 });
  useEffect(() => {
    gl.info.autoReset = false;
    return () => {
      gl.info.autoReset = true;
    };
  }, [gl]);
  useFrame((_, dt) => {
    acc.current.t += dt;
    acc.current.n += 1;
    if (acc.current.t >= 1) {
      const n = Math.max(acc.current.n, 1);
      onStats({ fps: Math.round(n / acc.current.t), calls: Math.round(gl.info.render.calls / n), tris: Math.round(gl.info.render.triangles / n) });
      gl.info.reset();
      acc.current = { t: 0, n: 0 };
    }
  });
  return null;
}

export function GarageSet({ quality, reflections, shadows }: { quality: "high" | "low"; reflections: number; shadows: boolean }) {
  return (
    <>
      <Suspense fallback={<color attach="background" args={["#0a0c11"]} />}>
        <GarageBackdrop />
      </Suspense>
      <fog attach="fog" args={["#0a0c11", 0.9, 2.4]} />
      <Environment resolution={reflections} frames={1} environmentIntensity={1.35}>
        <Lightformer form="rect" intensity={2.4} position={[0, 1.2, 0]} rotation-x={Math.PI / 2} scale={[1.6, 0.8, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[-1.2, 0.4, 0.6]} rotation-y={Math.PI / 2} scale={[1.4, 0.35, 1]} color="#6fa2ff" />
        <Lightformer form="rect" intensity={1.2} position={[1.2, 0.5, -0.6]} rotation-y={-Math.PI / 2} scale={[1.4, 0.4, 1]} />
        <Lightformer form="rect" intensity={1.6} position={[0, 0.3, 1.4]} scale={[2, 0.3, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[0, 0.3, -1.4]} rotation-y={Math.PI} scale={[2, 0.3, 1]} />
      </Environment>
      <directionalLight position={[0.5, 0.8, 0.4]} intensity={1.6} />
      <directionalLight position={[-0.6, 0.3, -0.5]} intensity={0.9} color="#7fa8ff" />
      <ambientLight intensity={0.08} />
      {/* display plinth */}
      <mesh position={[0, -0.003, 0]} receiveShadow>
        <cylinderGeometry args={[0.14, 0.142, 0.006, 96]} />
        <meshStandardMaterial color="#1b1e24" metalness={1} roughness={0.38} />
      </mesh>
      <mesh position={[0, -0.0035, 0]} rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.1415, 0.0007, 8, 128]} />
        <meshStandardMaterial color="#4c8dff" emissive="#3b7bff" emissiveIntensity={2.5} toneMapped={false} />
      </mesh>
      <mesh position={[0, -0.0062, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[0.32, 64]} />
        <meshStandardMaterial color="#0f1116" metalness={0.3} roughness={0.42} />
      </mesh>
      {shadows && <ContactShadows position={[0, 0.0003, 0]} scale={0.4} blur={2.2} opacity={0.75} far={0.08} resolution={quality === "high" ? 1024 : 256} />}
    </>
  );
}

export default function GarageViewer() {
  const [machineIdx, setMachineIdx] = useState(0);
  const entry = MACHINE_MODELS[machineIdx];
  const game = useGame();
  const [showParts, setShowParts] = useState(true);
  const [swap, setSwap] = useState(false);
  // open on the machine you race with (and go back to it for swapping its parts)
  const raceModelIdx = Math.max(0, MACHINE_MODELS.findIndex((m) => m.id === machineModelId(game.profile.machineId)));
  const [synced, setSynced] = useState(false);
  if (game.hydrated && !synced) {
    setSynced(true);
    setMachineIdx(raceModelIdx);
  }
  const equipped = useMemo(
    () => (showParts && game.hydrated ? fitEquipment(game.profile.parts.equipped, entry.id, game.profile.parts.owned).equipped : null),
    [showParts, game.hydrated, game.profile.parts.equipped, game.profile.parts.owned, entry.id],
  );
  const [isMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches);
  const g = useGraphics();
  const [lod, setLod] = useState<LodLevel>(g.garageLod);
  const [legacy, setLegacy] = useState(false);
  // PC-only ultra model (dense image-to-3D body, 4K livery), offered when the machine has one
  const [ultra, setUltra] = useState(false);
  const [quality, setQuality] = useState<"high" | "low">(g.shadows && g.reflections >= 128 ? "high" : "low");
  const [dpr, setDpr] = useState<number>(g.maxDpr);
  const [paint, setPaint] = useState(PAINT_SWATCHES[0].color);
  const [spin, setSpin] = useState(false);
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [meta, setMeta] = useState<MachineMetadata | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState({ fps: 0, calls: 0, tris: 0 });

  const ultraInfo = ULTRA_ENABLED ? meta?.lods?.ultra : undefined;
  const url = legacy && entry.legacy ? entry.legacy : ultra && ultraInfo ? asset(`/models/machines/${entry.id}/${ultraInfo.file}`) : entry.lods[lod];

  useEffect(() => {
    let alive = true;
    fetch(entry.metadata)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`metadata ${r.status}`))))
      .then((m: MachineMetadata) => alive && setMeta(m))
      .catch(() => alive && setMeta(null));
    return () => {
      alive = false;
    };
  }, [entry.metadata]);

  const partInfo: PartMeta | undefined = useMemo(() => {
    if (!selected || !meta) return undefined;
    return meta.parts.find((p) => p.object === selected);
  }, [selected, meta]);

  return (
    <div className="relative h-screen-tab w-full overflow-hidden bg-[#0a0c11] text-zinc-100">
      <Canvas
        shadows
        dpr={dpr}
        camera={{ position: isMobile ? [0.33, 0.22, 0.42] : [0.24, 0.13, 0.26], fov: 35, near: 0.005, far: 10 }}
        key={g.antialias ? "aa" : "noaa"}
        gl={{ antialias: g.antialias, toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1.05 }}
        onPointerMissed={() => setSelected(null)}
      >
        <FrameLimiter fps={g.fpsLimit} />
        {g.adaptive && <PerformanceMonitor
          onDecline={() => {
            setDpr(1);
            setQuality("low");
            setLod((l) => (l < 2 ? ((l + 1) as LodLevel) : l));
          }}
        />}
        <GarageSet quality={quality} reflections={quality === "high" ? g.reflections : 64} shadows={g.shadows} />
        <ModelErrorBoundary onError={setError} resetKey={url}>
          <Suspense fallback={null}>
            <MachineModel
            equipped={equipped}
              key={url}
              url={url}
              paint={paint}
              paintMaterial={entry.paintMaterial}
              spin={spin}
              hidden={hidden}
              selected={selected}
              onSelect={setSelected}
              glass={g.glassTransmission}
            />
          </Suspense>
        </ModelErrorBoundary>
        <OrbitControls
          makeDefault
          target={isMobile ? [0, 0.0, 0.0] : [0, 0.018, 0]}
          enableDamping
          minDistance={0.1}
          maxDistance={0.7}
          maxPolarAngle={Math.PI * 0.49}
        />
        <Stats onStats={setStats} />
      </Canvas>
      <LoadingOverlay />

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3 sm:p-4">
        <div className="pointer-events-auto rounded-xl bg-black/55 px-3 py-2 backdrop-blur">
          <div className="flex items-center gap-2">
            <Link href="/" className="rounded-md bg-white/10 px-2 py-0.5 text-xs">
              ← ホーム
            </Link>
            <div className="text-xs tracking-widest text-sky-300">GARAGE</div>
          </div>
          <div className="flex items-center gap-2">
            <button aria-label="前のマシン" onClick={() => { setSelected(null); setMachineIdx((i) => (i + MACHINE_MODELS.length - 1) % MACHINE_MODELS.length); }} className="rounded bg-white/10 px-2">‹</button>
            <div className="text-lg font-semibold">{entry.name}</div>
            <button aria-label="次のマシン" onClick={() => { setSelected(null); setMachineIdx((i) => (i + 1) % MACHINE_MODELS.length); }} className="rounded bg-white/10 px-2">›</button>
            <span className="text-[11px] text-zinc-500">{machineIdx + 1}/{MACHINE_MODELS.length}</span>
          </div>
          <div className="text-[11px] text-zinc-400">
            {legacy ? "改善前モデル" : LOD_LABELS[lod]}{g.showFps && <> ・ {stats.fps} fps ・ {stats.calls} draw ・ {(stats.tris / 1000).toFixed(1)}k tris</>}
          </div>
        </div>
        {partInfo && (
          <div className="pointer-events-auto max-w-[60%] rounded-xl bg-black/60 px-3 py-2 text-xs backdrop-blur sm:max-w-xs">
            <div className="text-sm font-semibold text-sky-200">{partInfo.object}</div>
            <div>種類: {partInfo.kind ?? "-"}</div>
            <div>素材: {partInfo.material ?? "-"}</div>
            <div>重量: {partInfo.mass_g != null ? `${partInfo.mass_g} g` : "-"}</div>
            <div>寸法: {partInfo.dimensions_mm?.map((v) => v.toFixed(1)).join(" × ")} mm</div>
            <div>
              交換: {partInfo.swappable ? "可" : "不可"} ・ 加工: {partInfo.machinable ? "可" : "不可"}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="absolute inset-x-4 top-24 rounded-lg bg-red-900/80 p-3 text-sm">
          モデルを読み込めませんでした（{error}）。
          <button className="ml-2 underline" onClick={() => { setError(null); setLod(2); setLegacy(false); }}>
            軽量モデルで再試行
          </button>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 p-3 sm:p-4">
        <div className="mx-auto flex max-w-3xl flex-col gap-2 rounded-2xl bg-black/60 p-3 text-sm backdrop-blur">
          {swap ? (
            <PartsSwapPanel onClose={() => setSwap(false)} />
          ) : (
          <>
          <button
            onClick={() => {
              setSelected(null);
              setShowParts(true);
              setMachineIdx(raceModelIdx);
              setSwap(true);
            }}
            className="self-start rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-4 py-2 text-sm font-bold shadow-lg shadow-blue-900/40"
          >
            🔧 パーツ交換
          </button>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-zinc-400">塗装</span>
            {PAINT_SWATCHES.map((s) => (
              <button
                key={s.color}
                aria-label={s.name}
                title={s.name}
                onClick={() => setPaint(s.color)}
                className={`h-7 w-7 rounded-full border-2 ${paint === s.color ? "border-sky-300" : "border-white/20"}`}
                style={{ background: s.color || "conic-gradient(#999, #fff, #999)" }}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-zinc-400">モデル</span>
            {([0, 1, 2] as LodLevel[]).map((l) => (
              <button
                key={l}
                onClick={() => { setLegacy(false); setUltra(false); setLod(l); }}
                className={`rounded-full px-3 py-1 ${!legacy && !ultra && lod === l ? "bg-sky-500 text-black" : "bg-white/10"}`}
              >
                {LOD_LABELS[l]}
              </button>
            ))}
            {ultraInfo && (
              <button
                onClick={() => { setLegacy(false); setUltra(true); }}
                className={`rounded-full px-3 py-1 ${ultra ? "bg-fuchsia-400 text-black" : "bg-white/10"}`}
                title={`${Math.round(ultraInfo.triangles / 1000)}k ポリゴン`}
              >
                超高画質（PC・{Math.round(ultraInfo.bytes / 1e6)}MB）
              </button>
            )}
            {entry.legacy && (
              <button onClick={() => setLegacy((v) => !v)} className={`rounded-full px-3 py-1 ${legacy ? "bg-amber-400 text-black" : "bg-white/10"}`}>
                改善前と比較
              </button>
            )}
            <button onClick={() => setShowParts((v) => !v)} className={`rounded-full px-3 py-1 ${showParts ? "bg-sky-500 text-black" : "bg-white/10"}`}>
              装着パーツを表示
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-zinc-400">パーツ</span>
            <button onClick={() => setSpin((v) => !v)} className={`rounded-full px-3 py-1 ${spin ? "bg-sky-500 text-black" : "bg-white/10"}`}>
              タイヤ・ローラー回転
            </button>
            {HIDEABLE.map((p) => (
              <button
                key={p}
                onClick={() => setHidden((h) => ({ ...h, [p]: !h[p] }))}
                className={`rounded-full px-3 py-1 ${hidden[p] ? "bg-white/5 text-zinc-500 line-through" : "bg-white/10"}`}
              >
                {p}
              </button>
            ))}
          </div>
          <div className="text-[11px] text-zinc-500">ドラッグで回転・ピンチ/ホイールで拡大縮小・タップでパーツ選択</div>
          </>
          )}
        </div>
      </div>
    </div>
  );
}

