"use client";

/**
 * Any screen that crashes: shows what went wrong (Next's default page hides the reason, which made a
 * device-only crash impossible to report), with "try again" and a way home.
 */
import { useEffect } from "react";
import Link from "next/link";

export default function ScreenError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const where = error instanceof Error ? (error.stack ?? "").split("\n").slice(0, 4).join("\n") : "";
  return (
    <div className="flex min-h-screen-tab items-center justify-center bg-[#0a0c11] p-4 text-zinc-100">
      <div className="w-full max-w-md rounded-2xl bg-[#11151d] p-5 shadow-xl">
        <div className="text-lg font-semibold">画面を表示できませんでした</div>
        <p className="mt-1 text-sm text-zinc-400">もう一度試すか、ホームに戻ってください。続くときは、下の文字をスクリーンショットで送ってください。</p>
        <pre className="mt-3 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-black/40 p-2 font-mono text-[10px] text-rose-200">
          {text}
          {where && `\n${where}`}
        </pre>
        <div className="mt-4 flex gap-2">
          <button onClick={() => retry()} className="flex-1 rounded-xl bg-emerald-400 py-2.5 font-semibold text-black">
            もう一度
          </button>
          <Link href="/" className="flex-1 rounded-xl bg-white/10 py-2.5 text-center">
            ホームへ
          </Link>
        </div>
      </div>
    </div>
  );
}
