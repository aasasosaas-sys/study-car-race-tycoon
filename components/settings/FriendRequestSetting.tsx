"use client";

/** Settings: refuse friend requests (SQL 008). Off also clears the requests waiting for me. */
import { useEffect, useState } from "react";
import { friendRequests, setAcceptRequests } from "@/cloud/social";
import { useCloud } from "@/cloud/sync";

export default function FriendRequestSetting() {
  const userId = useCloud((s) => s.userId);
  const [accept, setAccept] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    friendRequests()
      .then((r) => setAccept(r.accept))
      .catch(() => setErr("読み込めませんでした（オンラインのときに設定できます）"));
  }, [userId]);

  if (!userId) return null;
  const set = async (v: boolean) => {
    setBusy(true);
    setErr(null);
    try {
      await setAcceptRequests(v);
      setAccept(v);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="flex flex-col gap-1 rounded-2xl bg-white/5 p-3">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-sm">フレンド申し込みを断る</span>
        <button
          disabled={busy || accept === null}
          aria-pressed={accept === false}
          onClick={() => void set(!accept)}
          className={`rounded-full px-3 py-1 text-xs font-bold ${accept === false ? "bg-sky-500 text-black" : "bg-white/10 text-zinc-200"} disabled:opacity-50`}
        >
          {accept === null ? "…" : accept === false ? "オン" : "オフ"}
        </button>
      </div>
      <p className="text-[11px] text-zinc-400">オンにすると、だれからもフレンド申し込みが届かなくなります（届いている申し込みも消えます）。自分から申し込むことはできます。</p>
      {err && <p className="text-[11px] text-amber-200">{err}</p>}
    </section>
  );
}
