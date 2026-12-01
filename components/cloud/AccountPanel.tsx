"use client";

/** Account (ID + password, no email) and cloud save status, shown at the top of the settings screen. */
import { useState } from "react";
import { pushNow, reconcile, setDisplayName, signIn, signOut, signUp, useCloud, type CloudStatus } from "@/cloud/sync";

const STATUS: Record<CloudStatus, string> = {
  off: "使えません",
  loading: "確認中…",
  "signed-out": "ログインしていません",
  syncing: "同期中…",
  synced: "クラウドに保存済み",
  offline: "オフライン（あとで同期します）",
  conflict: "どちらのデータを使うか選んでください",
  error: "同期できませんでした",
};

export default function AccountPanel({ initialMode = "login" }: { initialMode?: "login" | "signup" }) {
  const c = useCloud();
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [editName, setEditName] = useState<string | null>(null);

  const run = async (f: () => Promise<string | null>) => {
    setBusy(true);
    setNote(null);
    try {
      setNote(await f());
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-2xl border border-sky-400/20 bg-sky-500/[0.06] p-3">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold">アカウント・クラウド保存</div>
        <div className={`text-[11px] ${c.status === "synced" ? "text-emerald-300" : c.status === "error" || c.status === "conflict" ? "text-rose-300" : "text-zinc-400"}`}>{STATUS[c.status]}</div>
      </div>

      {c.status === "off" && <p className="mt-2 text-xs text-zinc-400">この環境ではクラウド保存を使えません。</p>}

      {c.userId ? (
        <div className="mt-2 flex flex-col gap-2 text-xs">
          <div className="text-zinc-300">
            ID「{c.userId}」でログイン中。どの端末でもこの ID とパスワードでログインすれば、同じセーブの続きから遊べます。
          </div>
          <div className="flex items-center gap-2">
            <span className="text-zinc-400">表示名</span>
            {editName === null ? (
              <>
                <span className="font-semibold">{c.displayName || "（未設定）"}</span>
                <button onClick={() => setEditName(c.displayName)} className="rounded-md bg-white/10 px-2 py-0.5">
                  変更
                </button>
              </>
            ) : (
              <>
                <input value={editName} maxLength={20} onChange={(e) => setEditName(e.target.value)} className="w-32 rounded-md bg-black/40 px-2 py-1" />
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      const err = await setDisplayName(editName);
                      if (!err) setEditName(null);
                      return err;
                    })
                  }
                  className="rounded-md bg-sky-500 px-2 py-0.5 font-semibold text-black"
                >
                  保存
                </button>
              </>
            )}
          </div>
          {c.lastSyncAt && <div className="text-zinc-500">最後の同期 {new Date(c.lastSyncAt).toLocaleTimeString("ja-JP")}</div>}
          {c.message && <div className="text-amber-200">{c.message}</div>}
          <div className="flex gap-2">
            <button disabled={busy || c.status === "syncing"} onClick={() => void run(async () => (await pushNow(), await reconcile(), null))} className="rounded-lg bg-white/10 px-3 py-1.5">
              今すぐ同期
            </button>
            <button disabled={busy} onClick={() => void run(async () => (await signOut(), null))} className="rounded-lg bg-white/10 px-3 py-1.5">
              ログアウト
            </button>
          </div>
          <p className="text-[11px] text-zinc-500">ログアウトすると、もう一度ログインするまで遊べません（この端末のデータは残ります）。</p>
        </div>
      ) : (
        c.status !== "off" && (
          <form
            className="mt-2 flex flex-col gap-2 text-sm"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => (mode === "signup" ? signUp(loginId, password, name.trim()) : signIn(loginId, password)));
            }}
          >
            <div className="flex gap-1 text-xs">
              <button type="button" onClick={() => setMode("login")} className={`rounded-full px-3 py-1 ${mode === "login" ? "bg-sky-500 text-black" : "bg-white/10"}`}>
                ログイン
              </button>
              <button type="button" onClick={() => setMode("signup")} className={`rounded-full px-3 py-1 ${mode === "signup" ? "bg-sky-500 text-black" : "bg-white/10"}`}>
                新しく登録
              </button>
            </div>
            <input
              required
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="ID（半角英数字と _ で3〜20文字）"
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
              className="rounded-lg bg-black/40 px-3 py-2"
            />
            <input
              type="password"
              required
              minLength={6}
              autoComplete={mode === "signup" ? "new-password" : "current-password"}
              placeholder="パスワード（6文字以上）"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="rounded-lg bg-black/40 px-3 py-2"
            />
            {mode === "signup" && <input placeholder="表示名（フレンドに見える名前・20文字まで、空ならID）" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} className="rounded-lg bg-black/40 px-3 py-2" />}
            <button disabled={busy} className="rounded-lg bg-sky-500 px-3 py-2 font-semibold text-black disabled:opacity-50">
              {busy ? "送信中…" : mode === "signup" ? "登録する" : "ログイン"}
            </button>
            <p className="text-[11px] text-zinc-500">
              {mode === "signup" ? "登録すると、この端末の今のセーブがアカウントに保存されます。メールは使わないので、パスワードを忘れると戻せません。" : "ログインすると、アカウント（クラウド）のセーブで遊べます。この端末でもアカウントなしで遊んでいたときだけ、初回にどちらを使うか聞きます。"}
            </p>
          </form>
        )
      )}
      {note && <div className="mt-2 rounded-lg bg-white/5 px-3 py-2 text-xs text-sky-100">{note}</div>}
    </section>
  );
}
