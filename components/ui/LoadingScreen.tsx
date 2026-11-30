"use client";

import { useEffect, useState } from "react";
import { asset } from "@/lib/assetPath";

const TIPS = [
  "勉強した時間だけ、マシンがサーキットを走ります",
  "休憩するとマシンはピットに戻って充電します",
  "重心を低くするとコーナーで飛び出しにくくなります",
  "速いモーターほど電池の減りが早くなります",
  "15分勉強すると素材箱がもらえます",
  "画質設定でフレームレートを下げると電池が長持ちします",
];

/**
 * Full-screen loading screen (app start, route changes, 3D model downloads).
 * progress: 0–100 for a determinate bar, undefined for an indeterminate one.
 */
export default function LoadingScreen({ progress, label = "読み込み中", overlay = false }: { progress?: number; label?: string; overlay?: boolean }) {
  // start deterministic (this also renders during prerender), pick a random tip once mounted
  const [tip, setTip] = useState(0);
  useEffect(() => {
    setTip(Math.floor(Math.random() * TIPS.length));
    const id = setInterval(() => setTip((t) => (t + 1) % TIPS.length), 3500);
    return () => clearInterval(id);
  }, []);

  return (
    <div
      className={`${overlay ? "absolute inset-0 z-20 bg-[#0a0c11]/85 backdrop-blur-sm" : "fixed inset-0 z-50 bg-[#0a0c11]"} flex flex-col items-center justify-center gap-6 px-8 text-zinc-100`}
      role="status"
      aria-live="polite"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={asset("/icons/icon-192.png")} alt="" width={96} height={96} className="animate-[pulse_2.4s_ease-in-out_infinite] rounded-[22%] shadow-[0_0_40px_rgba(56,140,255,0.35)]" />
      <div className="text-center">
        <div className="text-[11px] tracking-[0.35em] text-sky-300">STUDY × MINI 4WD</div>
        <div className="text-xl font-semibold">勉強サーキット</div>
      </div>
      <div className="w-full max-w-xs">
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          {progress === undefined ? (
            <div className="h-full w-1/3 animate-[loadingbar_1.2s_ease-in-out_infinite] rounded-full bg-gradient-to-r from-sky-500 to-cyan-300" />
          ) : (
            <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-[width] duration-300" style={{ width: `${Math.max(3, Math.min(100, progress))}%` }} />
          )}
        </div>
        <div className="mt-2 flex justify-between text-[11px] text-zinc-400">
          <span>{label}…</span>
          {progress !== undefined && <span className="font-mono">{Math.round(progress)}%</span>}
        </div>
      </div>
      <p className="min-h-[2.5em] max-w-xs text-center text-xs text-zinc-400">💡 {TIPS[tip]}</p>
    </div>
  );
}
