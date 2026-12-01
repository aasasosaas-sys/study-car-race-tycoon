"use client";

/**
 * Step 2 of starting a race: the machine on a turntable in the garage, its rank and character bars,
 * a strip of the machines you own, and "race with this machine".
 */
import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, useProgress } from "@react-three/drei";
import * as THREE from "three";
import { GarageSet, MachineModel } from "@/components/garage/GarageViewer";
import AssetBoundary from "@/components/three/AssetBoundary";
import FrameLimiter from "@/components/three/FrameLimiter";
import LazyImg from "@/components/ui/LazyImg";
import { useBenches } from "@/components/ui/useBenches";
import { useGame } from "@/stores/gameStore";
import { useGraphics } from "@/stores/settingsStore";
import { getCourse } from "@/game/catalog";
import { buildMachine } from "@/game/parts/build";
import { fitEquipment } from "@/game/parts/compat";
import { CHASSIS_LABEL, LINEUP, lineupEntry, machineDisplayName, machineModelUrl, machineSpecFor, machineThumbnail, type LineupEntry } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";

/** Rank badge from the machine's class (its shop price). */
function rankOf(e: LineupEntry): "S" | "A" | "B" | "C" {
  const base = LINEUP.find((m) => m.id === e.id) ?? e;
  if (base.price >= 15000) return "S";
  if (base.price >= 11000) return "A";
  if (base.price >= 7000) return "B";
  return "C";
}

const RANK_STYLE = { S: "from-sky-400 to-blue-700", A: "from-fuchsia-400 to-violet-700", B: "from-emerald-400 to-teal-700", C: "from-zinc-300 to-zinc-600" } as const;

// body character relative to the whole lineup → 55..99
const span = (f: (m: LineupEntry) => number) => {
  const v = LINEUP.map(f);
  return { lo: Math.min(...v), hi: Math.max(...v) };
};
const R = {
  speed: span((m) => -m.dragArea + (m.chassis === "double" ? 0.0002 : 0)),
  accel: span((m) => -m.baseMassKg),
  corner: span((m) => -m.cgHeight + m.maxTireMm * 0.00002),
  stable: span((m) => m.baseMassKg * 0.2 - m.cgHeight),
};
const score = (v: number, r: { lo: number; hi: number }) => Math.round(55 + 44 * Math.min(1, Math.max(0, (v - r.lo) / Math.max(1e-9, r.hi - r.lo))));

function bars(e: LineupEntry): [string, string, number][] {
  return [
    ["⏱", "最高速度", score(-e.dragArea + (e.chassis === "double" ? 0.0002 : 0), R.speed)],
    ["⚡", "加速", score(-e.baseMassKg, R.accel)],
    ["↻", "コーナリング", score(-e.cgHeight + e.maxTireMm * 0.00002, R.corner)],
    ["⛨", "安定性", score(e.baseMassKg * 0.2 - e.cgHeight, R.stable)],
  ];
}

function Loading() {
  const { active, progress } = useProgress();
  if (!active) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center">
      <div className="rounded-full bg-black/60 px-4 py-1.5 text-xs text-sky-200 backdrop-blur">マシンを読み込み中 {Math.round(progress)}%</div>
    </div>
  );
}

export default function MachineSelect({ onBack, onRace }: { onBack: () => void; onRace: () => void }) {
  const { profile, selectMachine } = useGame();
  const g = useGraphics();
  const [isMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches);
  const owned = profile.machinesOwned;
  const [id, setId] = useState(owned.includes(profile.machineId) ? profile.machineId : owned[0]);
  const [error, setError] = useState<string | null>(null);
  const entry = lineupEntry(id);
  const course = useMemo(() => getCourse(profile.courseId), [profile.courseId]);
  const equipped = useMemo(() => fitEquipment(profile.parts.equipped, id, profile.parts.owned).equipped, [profile.parts.equipped, profile.parts.owned, id]);
  const jobs = useMemo(() => [{ id, machine: buildMachine(machineSpecFor(id), equipped, profile.research), course }], [id, equipped, course, profile.research]);
  const bench = useBenches(jobs).results[id];
  const url = asset(machineModelUrl(id, g.garageLod));
  const rank = rankOf(entry);

  return (
    <div className="relative h-screen-tab w-full overflow-hidden bg-[#0a0c11] text-zinc-100">
      <Canvas
        shadows={g.shadows}
        dpr={Math.min(g.maxDpr, 2)}
        camera={{ position: isMobile ? [0.3, 0.2, 0.38] : [0.27, 0.13, 0.31], fov: 35, near: 0.005, far: 10 }}
        gl={{ antialias: g.antialias, toneMapping: THREE.AgXToneMapping, toneMappingExposure: 1.05 }}
      >
        <FrameLimiter fps={g.fpsLimit} />
        <GarageSet quality={g.shadows && g.reflections >= 128 ? "high" : "low"} reflections={g.reflections} shadows={g.shadows} />
        <AssetBoundary key={url}>
          <Suspense fallback={null}>
            <MachineModel
              key={url}
              url={url}
              paint={profile.machineMods?.[id]?.paint ?? ""}
              paintMaterial="paint_main"
              spin={false}
              hidden={{}}
              selected={null}
              onSelect={() => {}}
              glass={g.glassTransmission}
              equipped={equipped}
            />
          </Suspense>
        </AssetBoundary>
        <OrbitControls makeDefault target={isMobile ? [0, -0.01, 0] : [0, 0.012, 0]} autoRotate autoRotateSpeed={1.2} enablePan={false} enableDamping minDistance={0.14} maxDistance={0.6} maxPolarAngle={Math.PI * 0.48} />
      </Canvas>
      <Loading />

      {/* top bar */}
      <header className="absolute inset-x-0 top-0 flex items-center gap-3 bg-gradient-to-b from-black/70 to-transparent px-3 pb-6 pt-3">
        <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm backdrop-blur" aria-label="ホーム">
          ⌂
        </Link>
        <button onClick={onBack} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm backdrop-blur">
          ← コース
        </button>
        <div className="min-w-0">
          <div className="text-[10px] tracking-widest text-sky-300">STEP 2 / 2</div>
          <div className="truncate text-base font-semibold">マシン選択 <span className="text-xs font-normal text-zinc-400">・{course.name}</span></div>
        </div>
        <div className="ml-auto rounded-full bg-black/50 px-3 py-1 font-mono text-sm text-amber-300 backdrop-blur">🪙 {profile.wallet.coins.toLocaleString()}</div>
      </header>

      {/* machine info */}
      <section className="pointer-events-none absolute left-3 top-20 w-[min(19rem,calc(100%-1.5rem))] rounded-2xl bg-black/45 p-3 backdrop-blur-sm">
        <div className="flex items-center gap-3">
          <div className={`flex h-14 w-14 shrink-0 flex-col items-center justify-center rounded-xl bg-gradient-to-br ${RANK_STYLE[rank]} shadow-lg shadow-sky-900/40`}>
            <div className="text-2xl font-black italic leading-none">{rank}</div>
            <div className="text-[9px] font-bold italic tracking-wider">RANK</div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-xl font-black italic tracking-wide">{machineDisplayName(id).toUpperCase()}</div>
            <div className="text-[11px] text-sky-200">
              {CHASSIS_LABEL[entry.chassis]}・タイヤ {entry.maxTireMm}mm まで
            </div>
          </div>
        </div>
        <p className="mt-2 text-xs text-zinc-300">{entry.tagline}</p>
        <div className="mt-2 flex flex-col gap-1.5">
          {bars(entry).map(([icon, label, v]) => (
            <div key={label} className="flex items-center gap-2 text-xs">
              <span className="w-4 text-center text-sky-300">{icon}</span>
              <span className="w-20 text-zinc-300">{label}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-all duration-500" style={{ width: `${v}%` }} />
              </div>
              <span className="w-6 text-right font-mono">{v}</span>
            </div>
          ))}
        </div>
        <div className="mt-2 border-t border-white/10 pt-2 text-[11px] text-zinc-400">
          {bench ? (
            <div className="flex flex-wrap gap-x-3">
              <span>予想ラップ {bench.bestLapS ? `${bench.bestLapS.toFixed(2)}秒` : "完走できず"}</span>
              <span>最高 {(bench.topSpeed * 3.6).toFixed(1)}km/h</span>
              <span>電池 {Math.round(bench.batteryMinutes)}分</span>
              <span className={bench.cornerRisk > 0.95 ? "text-rose-300" : ""}>{bench.cornerRisk > 1 ? "飛び出す！" : bench.cornerRisk > 0.95 ? "ギリギリ" : "安定"}</span>
            </div>
          ) : (
            "このコースでの試走を計算中…"
          )}
        </div>
      </section>

      {/* bottom: race button + owned machines */}
      <div className="absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-gradient-to-t from-black/80 via-black/50 to-transparent px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-8">
        {error && <div className="self-start rounded-lg bg-rose-500/20 px-3 py-1 text-xs text-rose-100">{error}</div>}
        <button
          onClick={() => {
            const err = id === profile.machineId ? null : selectMachine(id);
            if (err) setError(err);
            else onRace();
          }}
          className="self-end rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-6 py-3 text-base font-bold shadow-lg shadow-blue-900/50 ring-1 ring-sky-300/60"
        >
          このマシンでレース ›
        </button>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {owned.map((m) => (
            <button
              key={m}
              onClick={() => {
                setError(null);
                setId(m);
              }}
              className={`relative shrink-0 overflow-hidden rounded-xl border-2 bg-[#141a26] ${m === id ? "border-sky-400 shadow-lg shadow-sky-500/30" : "border-white/10"}`}
            >
              <LazyImg src={asset(machineThumbnail(m))} alt={machineDisplayName(m)} className="h-16 w-28 sm:h-20 sm:w-36" />
              <div className={`absolute inset-x-0 bottom-0 truncate px-1 py-0.5 text-[10px] font-semibold ${m === id ? "bg-sky-500 text-black" : "bg-black/60"}`}>
                {m === id ? "選択中" : machineDisplayName(m)}
              </div>
            </button>
          ))}
          <Link href="/shop" className="flex h-16 w-24 shrink-0 flex-col items-center justify-center rounded-xl border-2 border-dashed border-white/15 text-[11px] text-zinc-400 sm:h-20">
            <span className="text-lg">＋</span>マシンを買う
          </Link>
        </div>
      </div>
    </div>
  );
}
