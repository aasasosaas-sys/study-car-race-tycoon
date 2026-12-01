"use client";

/**
 * The game needs an account: while signed out, a full-screen sign-up / log-in screen covers the app.
 * Once the account is created (or logged in) it goes away and the game is playable. An overlay rather
 * than a wrapper, so the pages still prerender for the static export. Signed-in players stay playable
 * offline (the account is remembered on the device).
 */
import AccountPanel from "@/components/cloud/AccountPanel";
import { useCloud } from "@/cloud/sync";
import { asset } from "@/lib/assetPath";

export default function AccountGate() {
  const show = useCloud((s) => s.status === "signed-out" && !s.userId);
  if (!show) return null;
  return (
    <div className="fixed inset-0 z-[80] overflow-y-auto bg-[#07090e]" role="dialog" aria-label="アカウント">
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-center gap-4 p-5">
        <div className="flex flex-col items-center gap-2 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset("/icons/icon-192.png")} alt="" width={72} height={72} className="rounded-2xl" />
          <h1 className="text-2xl font-bold tracking-wide text-zinc-100">勉強サーキット</h1>
          <p className="text-xs text-zinc-400">
            遊ぶにはアカウントが必要です。ID とパスワードを決めて登録すると、すぐに始められます。セーブはクラウドに保存されるので、ほかの端末でも同じ ID で続きから遊べます。
          </p>
        </div>
        <AccountPanel initialMode="signup" />
      </div>
    </div>
  );
}
