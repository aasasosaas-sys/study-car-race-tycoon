"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls, useGLTF } from "@react-three/drei";
import * as THREE from "three";
import LoadingScreen from "@/components/ui/LoadingScreen";
import ModelProgress from "@/components/ui/ModelProgress";
import { useGame } from "@/stores/gameStore";
import { useGraphics } from "@/stores/settingsStore";
import { asset } from "@/lib/assetPath";
import { machineDisplayName, machineModelUrl, machineSpecFor } from "@/game/machines/lineup";
import { totalMass } from "@/game/machines/types";
import { SHELL, workEffect, type WorkOp } from "@/game/custom/machining";
import { applyMachining, bodyMeshes, type MachiningVisual } from "@/three/machines/machiningVisuals";
import { applyPartVisuals } from "@/three/machines/partVisuals";
import { fitEquipment } from "@/game/parts/compat";

type Tool = "view" | "drill" | "sand" | "spray" | "pen";
const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: "view", label: "👀 視点", hint: "ドラッグで回す・ピンチで拡大" },
  { id: "drill", label: "🔩 ドリル", hint: "ボディをタップして穴を開ける" },
  { id: "sand", label: "🪚 やすり", hint: "なぞって削る（薄くして軽くする）" },
  { id: "spray", label: "🎨 スプレー", hint: "なぞってふんわり塗る" },
  { id: "pen", label: "🖊 ペン", hint: "なぞって細い線を描く" },
];
const COLORS = ["#ffffff", "#111214", "#d81f2a", "#f2c200", "#1f4fd8", "#1fa84f", "#ff7a00", "#7a2bd1", "#00b3c7", "#ff4fa3", "#c0c4ca", "#c9a227"];

function Model({ url, machineId, tool, size, color, onStroke }: { url: string; machineId: string; tool: Tool; size: number; color: string; onStroke: (ops: WorkOp[]) => void }) {
  const gltf = useGLTF(url);
  const profile = useGame((s) => s.profile);
  // the model is cloned once per (model, machine); the machining visuals are (re)built in an effect so
  // React's mount → cleanup → mount in development cannot lose them; later operations are added incrementally
  const { scene, root } = useMemo(() => {
    const s = gltf.scene.clone(true);
    s.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
    });
    const equipped = fitEquipment(profile.parts.equipped, machineId, profile.parts.owned).equipped;
    s.position.y += applyPartVisuals(s, equipped, profile.machineMods[machineId]?.paint).rideHeight;
    return { scene: s, root: s.getObjectByName("Machine_001") ?? s.children[0] ?? s };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gltf, machineId]);
  const bodies = useMemo(() => new Set(bodyMeshes(root)), [root]);
  const visRef = useRef<MachiningVisual | null>(null);
  useEffect(() => {
    const v = applyMachining(root, useGame.getState().profile.machineWork[machineId]);
    visRef.current = v;
    return () => {
      v.dispose();
      visRef.current = null;
    };
  }, [root, machineId]);
  const vis = { add: (op: WorkOp) => visRef.current?.add(op) };

  const stroke = useRef<{ ops: WorkOp[]; last: THREE.Vector3 | null } | null>(null);
  const toOp = (e: ThreeEvent<PointerEvent>): WorkOp | null => {
    if (!bodies.has(e.object as THREE.Mesh) || !e.face) return null;
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const p = e.point.clone().applyMatrix4(inv);
    const n = e.face.normal.clone().transformDirection(e.object.matrixWorld).transformDirection(inv);
    // face normals of a double-sided shell may point inward: make it face the camera
    const toCam = e.ray.direction.clone().negate().transformDirection(inv);
    if (n.dot(toCam) < 0) n.negate();
    const P: [number, number, number] = [p.x, p.y, p.z];
    const N: [number, number, number] = [n.x, n.y, n.z];
    if (tool === "drill") return { t: "drill", p: P, n: N, r: size };
    if (tool === "sand") return { t: "sand", p: P, n: N, r: size, d: 0.00015 };
    return { t: "paint", p: P, n: N, r: size, color, soft: tool === "spray" };
  };
  const dab = (e: ThreeEvent<PointerEvent>) => {
    const op = toOp(e);
    if (!op || !stroke.current) return;
    const pt = new THREE.Vector3(...op.p);
    const spacing = op.t === "paint" && !op.soft ? op.r * 0.6 : op.r * 0.9;
    const last = stroke.current.last;
    if (last && last.distanceTo(pt) < spacing) return;
    // pointer events arrive sparsely on fast strokes: fill the gap so lines stay continuous
    const steps = last ? Math.min(30, Math.floor(last.distanceTo(pt) / spacing)) : 1;
    for (let k = 1; k <= steps; k++) {
      const q = last ? last.clone().lerp(pt, k / steps) : pt;
      const o = { ...op, p: [q.x, q.y, q.z] as [number, number, number] };
      stroke.current.ops.push(o);
      vis.add(o);
    }
    stroke.current.last = pt;
  };

  return (
    <primitive
      object={scene}
      onPointerDown={(e: ThreeEvent<PointerEvent>) => {
        if (tool === "view") return;
        e.stopPropagation();
        if (tool === "drill") {
          const op = toOp(e);
          if (op) {
            vis.add(op);
            onStroke([op]);
          }
          return;
        }
        stroke.current = { ops: [], last: null };
        (e.target as Element | null)?.setPointerCapture?.(e.pointerId);
        dab(e);
      }}
      onPointerMove={(e: ThreeEvent<PointerEvent>) => {
        if (tool === "view" || tool === "drill" || !stroke.current) return;
        e.stopPropagation();
        dab(e);
      }}
      onPointerUp={() => {
        if (stroke.current?.ops.length) onStroke(stroke.current.ops);
        stroke.current = null;
      }}
    />
  );
}

export default function MachiningEditor() {
  const params = useSearchParams();
  const { hydrated, profile, active, workBatch, undoWork } = useGame();
  const g = useGraphics();
  const machineId = params.get("id") && profile.machinesOwned.includes(params.get("id")!) ? params.get("id")! : profile.machineId;
  const [tool, setTool] = useState<Tool>("drill");
  const [sizes, setSizes] = useState<Record<Exclude<Tool, "view">, number>>({ drill: 0.0025, sand: 0.004, spray: 0.006, pen: 0.0012 });
  const [color, setColor] = useState("#ffffff");
  const [strokes, setStrokes] = useState<number[]>([]);
  const [rebuild, setRebuild] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const work = profile.machineWork[machineId];

  const stats = useMemo(() => {
    const base = machineSpecFor(machineId);
    const fx = workEffect(work, totalMass(base) + (work ? 0 : 0), base.cgHeight);
    return fx;
  }, [machineId, work]);

  if (!hydrated) return <LoadingScreen label="セーブデータを読み込み中" />;
  const locked = !!active && profile.machineId === machineId;
  const url = asset(machineModelUrl(machineId, g.garageLod === 2 ? 1 : 0));
  const size = tool === "view" ? 0 : sizes[tool];
  // effect relative to the untouched machine
  const spec = machineSpecFor(machineId);
  const massG = totalMass(spec) * 1000;

  return (
    <div className="relative flex h-screen-tab flex-col overflow-hidden bg-[#0a0c11] text-zinc-100">
      <div className="relative min-h-0 flex-1">
        <Canvas key={`${machineId}-${rebuild}`} dpr={[1, g.maxDpr]} camera={{ position: [0.22, 0.16, 0.24], fov: 40, near: 0.005, far: 10 }} gl={{ antialias: true, toneMapping: THREE.AgXToneMapping }}>
          <color attach="background" args={["#0d1118"]} />
          <Environment resolution={g.reflections} frames={1} environmentIntensity={1.1}>
            <Lightformer form="rect" intensity={2.4} position={[0, 2, 0]} rotation-x={Math.PI / 2} scale={[3, 3, 1]} />
            <Lightformer form="rect" intensity={1.2} position={[-2, 0.6, 1]} rotation-y={Math.PI / 2} scale={[3, 1, 1]} color="#6fa2ff" />
            <Lightformer form="rect" intensity={1} position={[2, 0.6, -1]} rotation-y={-Math.PI / 2} scale={[3, 1, 1]} />
          </Environment>
          <hemisphereLight args={["#cfe0ff", "#111318", 0.7]} />
          <directionalLight position={[0.5, 1, 0.4]} intensity={1.6} />
          <Suspense fallback={null}>
            <Model url={url} machineId={machineId} tool={locked ? "view" : tool} size={size} color={color} onStroke={(ops) => {
              const err = workBatch(machineId, ops);
              if (err) {
                setMessage(err);
                setRebuild((r) => r + 1);
              } else setStrokes((s) => [...s, ops.length]);
            }} />
          </Suspense>
          <ContactShadows position={[0, 0, 0]} scale={0.6} blur={2} opacity={0.5} far={0.1} />
          <OrbitControls enabled={tool === "view" || locked} target={[0, 0.015, 0]} minDistance={0.08} maxDistance={0.8} />
        </Canvas>
        <ModelProgress />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
          <Link href="/workshop" className="pointer-events-auto rounded-lg bg-black/55 px-3 py-1.5 text-sm backdrop-blur">
            ← ワークショップ
          </Link>
          <div className="rounded-xl bg-black/55 px-3 py-2 text-right text-xs backdrop-blur">
            <div className="font-semibold">{machineDisplayName(machineId)}</div>
            <div>
              重さ <span className="font-mono">{massG.toFixed(1)}g</span>（−{(stats.massRemovedKg * 1000).toFixed(2)}g）
            </div>
            <div>
              重心 <span className="font-mono">{(stats.cgDelta * 1000).toFixed(2)}mm</span>・強度 <span className={`font-mono ${stats.strength < 0.7 ? "text-rose-300" : ""}`}>{Math.round(stats.strength * 100)}%</span>
            </div>
            <div className="text-zinc-400">
              穴 {stats.holes}/{SHELL.maxHoles}・加工 {work?.ops.length ?? 0}
            </div>
          </div>
        </div>
        {locked && <div className="absolute inset-x-3 top-20 rounded-lg bg-amber-500/80 px-3 py-2 text-sm text-black">走行中のマシンは加工できません（勉強を終えると加工できます）</div>}
        {message && (
          <div className="absolute inset-x-3 top-20 rounded-lg bg-rose-500/80 px-3 py-2 text-sm" onClick={() => setMessage(null)}>
            {message}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-2 border-t border-white/10 bg-[#0c0f16] p-3">
        <div className="grid grid-cols-5 gap-1.5">
          {TOOLS.map((t) => (
            <button key={t.id} onClick={() => setTool(t.id)} className={`rounded-lg py-2 text-xs font-semibold ${tool === t.id ? "bg-sky-500 text-black" : "bg-white/10"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="text-[11px] text-zinc-400">{TOOLS.find((t) => t.id === tool)?.hint}</div>
        {tool !== "view" && (
          <label className="flex items-center gap-2 text-xs">
            <span className="w-16 text-zinc-400">{tool === "drill" ? "穴の直径" : "大きさ"}</span>
            {tool === "drill" ? (
              <span className="flex flex-1 gap-1">
                {SHELL.drillRadii.map((r) => (
                  <button key={r} onClick={() => setSizes({ ...sizes, drill: r })} className={`flex-1 rounded py-1 ${sizes.drill === r ? "bg-sky-500 text-black" : "bg-white/10"}`}>
                    {(r * 2000).toFixed(0)}mm
                  </button>
                ))}
              </span>
            ) : (
              <>
                <input
                  type="range"
                  min={tool === "pen" ? 0.0006 : 0.002}
                  max={tool === "pen" ? 0.003 : 0.012}
                  step={0.0002}
                  value={sizes[tool]}
                  onChange={(e) => setSizes({ ...sizes, [tool]: Number(e.target.value) })}
                  className="flex-1 accent-sky-400"
                />
                <span className="w-12 text-right font-mono">{(sizes[tool] * 2000).toFixed(1)}mm</span>
              </>
            )}
          </label>
        )}
        {(tool === "spray" || tool === "pen") && (
          <div className="flex flex-wrap gap-1.5">
            {COLORS.map((c) => (
              <button key={c} aria-label={c} onClick={() => setColor(c)} className={`h-7 w-7 rounded-full border-2 ${color === c ? "border-sky-300" : "border-white/10"}`} style={{ background: c }} />
            ))}
            <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-7 w-9 rounded bg-transparent" aria-label="好きな色" />
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <button
            disabled={!work?.ops.length || locked}
            onClick={() => {
              const n = strokes.length ? strokes[strokes.length - 1] : 1;
              const err = undoWork(machineId, n);
              if (err) setMessage(err);
              setStrokes((s) => s.slice(0, -1));
              setRebuild((r) => r + 1);
            }}
            className="rounded-lg bg-white/10 py-2 text-sm disabled:opacity-30"
          >
            ↶ 元に戻す
          </button>
          <button
            disabled={!work?.ops.length || locked}
            onClick={() => {
              const err = undoWork(machineId, Infinity);
              if (err) setMessage(err);
              setStrokes([]);
              setRebuild((r) => r + 1);
            }}
            className="rounded-lg bg-rose-500/30 py-2 text-sm disabled:opacity-30"
          >
            新しいボディに戻す
          </button>
        </div>
        <div className="text-[10px] text-zinc-500">穴を開けたり削ったりすると軽く・重心が低くなるが、削りすぎるとボディが弱くなり、強い着地で割れてコースアウトしやすくなる。</div>
      </div>
    </div>
  );
}
