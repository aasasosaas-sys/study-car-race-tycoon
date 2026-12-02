"use client";

/**
 * Step 2 without 3D: shown when the 3D machine picker fails on a device (WebGL, a model, a chunk that
 * did not load...). The race can always be started from here; the error text helps find the cause.
 */
import { useState } from "react";
import Link from "next/link";
import LazyImg from "@/components/ui/LazyImg";
import { useGame } from "@/stores/gameStore";
import { getCourse } from "@/game/catalog";
import { machineDisplayName, machineThumbnail } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";

export default function SimpleMachinePick({ onBack, onRace, error }: { onBack: () => void; onRace: () => void; error?: string }) {
  const { profile, selectMachine } = useGame();
  const owned = profile.machinesOwned;
  const [id, setId] = useState(owned.includes(profile.machineId) ? profile.machineId : owned[0]);
  const [msg, setMsg] = useState<string | null>(null);
  const course = getCourse(profile.courseId);

  return (
    <div className="min-h-screen-tab bg-[#0a0c11] pb-16 text-zinc-100">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <header className="flex items-center gap-3">
          <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm" aria-label="ホーム">
            ⌂
          </Link>
          <button onClick={onBack} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
            ← コース
          </button>
          <div className="min-w-0">
            <div className="text-[10px] tracking-widest text-sky-300">STEP 2 / 2</div>
            <div className="truncate text-base font-semibold">
              マシン選択 <span className="text-xs font-normal text-zinc-400">・{course.name}</span>
            </div>
          </div>
        </header>
        <div className="rounded-xl bg-amber-500/15 px-3 py-2 text-xs text-amber-100">
          この端末では3Dのマシン表示を出せなかったので、かんたん表示にしています。レースはこのまま始められます。
          {error && <div className="mt-1 break-all font-mono text-[10px] text-amber-200/70">{error}</div>}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {owned.map((m) => (
            <button
              key={m}
              onClick={() => {
                setMsg(null);
                setId(m);
              }}
              className={`relative overflow-hidden rounded-xl border-2 bg-[#141a26] ${m === id ? "border-sky-400 shadow-lg shadow-sky-500/30" : "border-white/10"}`}
            >
              <LazyImg src={asset(machineThumbnail(m))} alt={machineDisplayName(m)} className="aspect-video w-full" />
              <div className={`truncate px-2 py-1 text-xs font-semibold ${m === id ? "bg-sky-500 text-black" : "bg-black/60"}`}>{machineDisplayName(m)}</div>
            </button>
          ))}
        </div>
        {msg && <div className="rounded-lg bg-rose-500/20 px-3 py-1 text-xs text-rose-100">{msg}</div>}
        <button
          onClick={() => {
            const err = id === profile.machineId ? null : selectMachine(id);
            if (err) setMsg(err);
            else onRace();
          }}
          className="rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 px-6 py-3 text-base font-bold shadow-lg shadow-blue-900/50 ring-1 ring-sky-300/60"
        >
          このマシンでレース ›
        </button>
      </div>
    </div>
  );
}
