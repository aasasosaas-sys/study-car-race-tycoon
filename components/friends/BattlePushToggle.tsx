"use client";

/**
 * "Notify me when an opponent starts studying" for lap battles (cloud/push.ts). Only offered in the installed
 * web app (home screen); in a browser tab it explains how to get it.
 */
import { useEffect, useState } from "react";
import { disablePush, enablePush, isWebApp, pushEnabled, pushSupported } from "@/cloud/push";

export default function BattlePushToggle() {
  const [app, setApp] = useState<boolean | null>(null);
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    const a = isWebApp() && pushSupported();
    void pushEnabled().then((e) => {
      setApp(a);
      setOn(a && e);
    });
  }, []);

  if (app === null) return null;
  if (!app)
    return <p className="rounded-xl bg-white/5 px-3 py-2 text-[11px] text-zinc-400">🔔 ホーム画面に追加したアプリで開くと、勝負の相手が勉強を始めたときに通知を受け取れます。</p>;

  const toggle = async () => {
    setBusy(true);
    setMsg(null);
    try {
      if (on) {
        await disablePush();
        setOn(false);
      } else {
        await enablePush();
        setOn(true);
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-1 rounded-xl bg-white/5 px-3 py-2">
      <div className="flex items-center gap-2">
        <span className="flex-1 text-sm">🔔 相手が勉強を始めたら通知</span>
        <button
          onClick={() => void toggle()}
          disabled={busy}
          aria-pressed={on}
          className={`rounded-full px-3 py-1 text-xs font-bold ${on ? "bg-sky-500 text-black" : "bg-white/10 text-zinc-200"} disabled:opacity-50`}
        >
          {busy ? "…" : on ? "オン" : "オフ"}
        </button>
      </div>
      {msg && <div className="text-[11px] text-amber-200">{msg}</div>}
    </div>
  );
}
