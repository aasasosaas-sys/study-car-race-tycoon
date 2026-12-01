"use client";

/**
 * Enter the real study time when the timer was left running. Only shorter than the recorded time
 * (game/session/correct.ts). Hours + minutes fields and quick "−N min" buttons.
 */
import { useState } from "react";
import { formatDuration } from "@/game/study/timer";

const MIN = 60_000;

export default function StudyTimeEditor({ currentMs, confirmLabel, note, onSubmit, onCancel }: { currentMs: number; confirmLabel: string; note?: string; onSubmit: (ms: number) => void; onCancel: () => void }) {
  const maxMin = Math.floor(currentMs / MIN);
  const [total, setTotal] = useState(maxMin);
  const h = Math.floor(total / 60);
  const m = total % 60;
  const set = (v: number) => setTotal(Math.max(0, Math.min(maxMin, Math.round(v))));
  const ok = total * MIN < currentMs;
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="text-xs text-zinc-400">記録された勉強時間 {formatDuration(currentMs)}。実際に勉強していた時間を入れてください（短くすることだけできます）。</div>
      <div className="flex items-center justify-center gap-1 text-lg">
        <input type="number" inputMode="numeric" min={0} value={h} onChange={(e) => set(Number(e.target.value || 0) * 60 + m)} className="w-16 rounded-lg bg-white/10 px-2 py-1 text-right font-mono" aria-label="時間" />
        <span>時間</span>
        <input type="number" inputMode="numeric" min={0} max={59} value={m} onChange={(e) => set(h * 60 + Math.min(59, Number(e.target.value || 0)))} className="w-16 rounded-lg bg-white/10 px-2 py-1 text-right font-mono" aria-label="分" />
        <span>分</span>
      </div>
      <div className="flex flex-wrap justify-center gap-1">
        {[5, 15, 30, 60].map((d) => (
          <button key={d} onClick={() => set(total - d)} className="rounded-full bg-white/10 px-3 py-1 text-xs">
            −{d >= 60 ? `${d / 60}時間` : `${d}分`}
          </button>
        ))}
      </div>
      {note && <div className="text-[11px] text-amber-200/80">{note}</div>}
      <div className="mt-1 flex gap-2">
        <button onClick={onCancel} className="flex-1 rounded-xl bg-white/10 py-2">
          やめる
        </button>
        <button onClick={() => ok && onSubmit(total * MIN)} disabled={!ok} className="flex-1 rounded-xl bg-sky-500 py-2 font-semibold text-black disabled:opacity-40">
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
