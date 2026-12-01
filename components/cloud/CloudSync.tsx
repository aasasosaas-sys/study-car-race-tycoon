"use client";

/**
 * Starts the cloud save (cloud/sync.ts) once for the whole app, and asks which save to keep the first time
 * this device is linked to an account while both have different progress (after that the cloud always wins).
 */
import { useEffect } from "react";
import { resolveConflict, startCloudSync, useCloud, type SaveSummary } from "@/cloud/sync";
import { formatDuration } from "@/game/study/timer";

export default function CloudSync() {
  useEffect(() => startCloudSync(), []);
  const conflict = useCloud((s) => s.conflict);
  if (!conflict) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm" role="dialog" aria-label="どちらのデータを使いますか">
      <div className="w-full max-w-md rounded-2xl border border-sky-400/30 bg-[#0d1220] p-4 text-zinc-100">
        <div className="text-base font-bold">どちらのデータを使いますか？</div>
        <p className="mt-1 text-xs text-zinc-400">
          この端末とクラウド（ほかの端末）で、別々に進んだセーブがあります。選ばなかったほうは消えます。聞くのはこの1回だけで、これからはログイン中はクラウドのセーブを使います。
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Card title="クラウド（おすすめ）" s={conflict.remote} primary onPick={() => void resolveConflict("remote")} />
          <Card title="この端末" s={conflict.local} onPick={() => void resolveConflict("local")} />
        </div>
      </div>
    </div>
  );
}

function Card({ title, s, primary, onPick }: { title: string; s: SaveSummary; primary?: boolean; onPick: () => void }) {
  return (
    <div className={`flex flex-col gap-1 rounded-xl p-3 text-xs ${primary ? "bg-sky-500/15 ring-1 ring-sky-400/60" : "bg-white/5"}`}>
      <div className="text-sm font-semibold text-sky-200">{title}</div>
      <div>累計の勉強 {formatDuration(s.lifetimeStudyMs)}</div>
      <div>コイン {s.coins.toLocaleString()}</div>
      <div>マシン {s.machines}台・パーツ {s.parts}個</div>
      {s.updatedAt && <div className="text-zinc-500">保存 {new Date(s.updatedAt).toLocaleString("ja-JP")}</div>}
      <button onClick={onPick} className={`mt-1 rounded-lg px-3 py-1.5 text-xs font-bold ${primary ? "bg-sky-500 text-black" : "bg-white/10 text-zinc-200"}`}>
        こちらを使う
      </button>
    </div>
  );
}
