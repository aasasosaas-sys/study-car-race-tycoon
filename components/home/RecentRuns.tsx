"use client";

/** The latest study runs on the home screen; each can be shortened if the timer was left running. */
import { useState } from "react";
import { useGame } from "@/stores/gameStore";
import { formatDuration } from "@/game/study/timer";
import StudyTimeEditor from "@/components/study/StudyTimeEditor";

export default function RecentRuns() {
  const history = useGame((s) => s.profile.history);
  const correctRecord = useGame((s) => s.correctRecord);
  const [editing, setEditing] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  if (history.length === 0) return <div className="text-sm text-zinc-500">まだ記録がありません。レースを始めると、勉強した時間だけマシンが走ります。</div>;
  return (
    <div className="flex flex-col gap-1">
      {msg && (
        <div className="rounded-lg bg-sky-500/10 px-2 py-1.5 text-xs text-sky-100" onClick={() => setMsg(null)}>
          {msg}
        </div>
      )}
      <ul className="divide-y divide-white/5 text-sm">
        {history.slice(0, 5).map((h) => (
          <li key={h.id} className="py-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-zinc-400">{new Date(h.endedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
              <span className="font-mono">
                {formatDuration(h.studyMs, false)}
                {h.correctedFromMs !== undefined && <span className="ml-1 text-[10px] text-zinc-500">修正済</span>}
              </span>
              <span>{h.laps}周</span>
              <span className="text-amber-300">+{h.coins}</span>
              <button onClick={() => { setMsg(null); setEditing(editing === h.id ? null : h.id); }} className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] text-zinc-300">
                直す
              </button>
            </div>
            {editing === h.id && (
              <div className="mt-2 rounded-xl bg-white/5 p-3">
                <StudyTimeEditor
                  currentMs={h.studyMs}
                  confirmLabel="この時間に直す"
                  note="多すぎた分のコイン・研究pt・周回が差し引かれます。届かなくなった日次の報酬（箱・メダル）は、使っていなければ返却されます。"
                  onCancel={() => setEditing(null)}
                  onSubmit={(ms) => {
                    setMsg(correctRecord(h.id, ms));
                    setEditing(null);
                  }}
                />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
