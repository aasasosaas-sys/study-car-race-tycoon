"use client";

/** Friend requests waiting for me (accept / decline) and the ones I sent (take back). SQL 008. */
import { useCallback, useEffect, useState } from "react";
import { answerRequest, cancelRequest, friendRequests, type FriendRequest } from "@/cloud/social";

export default function FriendRequests({ onChanged, onError }: { onChanged: () => void; onError: (e: unknown) => void }) {
  const [data, setData] = useState<{ incoming: FriendRequest[]; outgoing: FriendRequest[] } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await friendRequests());
    } catch (e) {
      onError(e);
    }
  }, [onError]);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const poll = window.setInterval(() => void load(), 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(poll);
    };
  }, [load]);

  const act = async (key: string, f: () => Promise<void>) => {
    setBusy(key);
    try {
      await f();
      await load();
      onChanged();
    } catch (e) {
      onError(e);
    } finally {
      setBusy(null);
    }
  };

  if (!data || (data.incoming.length === 0 && data.outgoing.length === 0)) return null;
  return (
    <div className="flex flex-col gap-2">
      {data.incoming.length > 0 && (
        <div className="rounded-xl bg-sky-500/10 p-3 ring-1 ring-sky-400/30">
          <div className="mb-1 text-xs font-semibold text-sky-200">フレンド申し込みが届いています</div>
          {data.incoming.map((r) => (
            <div key={r.id} className="flex items-center gap-2 py-1 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {r.name} <span className="text-[11px] text-zinc-500">@{r.id}</span>
              </span>
              <button disabled={busy !== null} onClick={() => void act(r.id, () => answerRequest(r.id, true))} className="rounded-lg bg-sky-500 px-3 py-1 text-xs font-bold text-black disabled:opacity-50">
                承認
              </button>
              <button disabled={busy !== null} onClick={() => void act(r.id, () => answerRequest(r.id, false))} className="rounded-lg bg-white/10 px-3 py-1 text-xs disabled:opacity-50">
                断る
              </button>
            </div>
          ))}
        </div>
      )}
      {data.outgoing.length > 0 && (
        <div className="rounded-xl bg-white/5 p-3">
          <div className="mb-1 text-xs text-zinc-400">承認待ちの申し込み</div>
          {data.outgoing.map((r) => (
            <div key={r.id} className="flex items-center gap-2 py-1 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {r.name} <span className="text-[11px] text-zinc-500">@{r.id}</span>
              </span>
              <button disabled={busy !== null} onClick={() => void act(r.id, () => cancelRequest(r.id))} className="rounded-lg bg-white/10 px-3 py-1 text-xs disabled:opacity-50">
                取り消す
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
