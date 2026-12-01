"use client";

/**
 * Friends (add by ID; see who is studying right now, today's and total study time) and the study-time
 * ranking (friends / everyone). Needs an account (settings) and the SQL in database/supabase/003_*.sql.
 */
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useCloud } from "@/cloud/sync";
import { addFriend, listFriends, liveSessionMs, ranking, removeFriend, requestNote, type Friend, type RankRow } from "@/cloud/social";
import FriendRequests from "@/components/friends/FriendRequests";
import { formatDuration } from "@/game/study/timer";
import { dayKey } from "@/game/economy/rewards";
import { LINEUP, machineThumbnail } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";
import BattlesPanel from "@/components/friends/BattlesPanel";

const STALE_MS = 12 * 3600_000;
const hours = (ms: number) => `${(ms / 3600_000).toFixed(1)} 時間`;

function friendlyError(e: unknown): string {
  const m = (e as Error)?.message ?? String(e);
  if (/Could not find the function|PGRST202|does not exist/i.test(m)) return "サーバーの準備がまだです（フレンド用の SQL が未実行）";
  if (/Failed to fetch|NetworkError/i.test(m)) return "オフラインです";
  return m;
}

function MachineThumb({ id }: { id: string | null }) {
  const known = !!id && LINEUP.some((m) => m.id === id);
  return (
    <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg bg-white/5">
      {known && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={asset(machineThumbnail(id!))} alt="" className="h-full w-full object-cover" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
      )}
    </div>
  );
}

export default function FriendsScreen() {
  const { userId, status } = useCloud();
  // a battle notification opens ?tab=battles
  const [tab, setTab] = useState<"friends" | "battles" | "ranking">(() =>
    typeof window !== "undefined" && new URLSearchParams(window.location.search).get("tab") === "battles" ? "battles" : "friends",
  );
  const [friends, setFriends] = useState<Friend[] | null>(null);
  const [rank, setRank] = useState<{ rows: RankRow[]; me?: number | null } | null>(null);
  const [scope, setScope] = useState<"friends" | "all">("friends");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [newId, setNewId] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const showError = useCallback((e: unknown) => setError(friendlyError(e)), []);
  const refresh = useCallback(async () => {
    if (!userId || tab === "battles") return;
    try {
      if (tab === "friends") setFriends(await listFriends());
      else setRank(await ranking(scope));
      setError(null);
    } catch (e) {
      setError(friendlyError(e));
    }
  }, [userId, tab, scope]);

  useEffect(() => {
    // first load right away, then every 30 s while the screen is open
    const first = window.setTimeout(() => void refresh(), 0);
    const poll = window.setInterval(() => void refresh(), 30_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(poll);
    };
  }, [refresh]);
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  if (!userId) {
    return (
      <div className="min-h-screen-tab bg-[#0a0c11] p-4 text-zinc-100">
        <div className="mx-auto flex max-w-xl flex-col items-center gap-3 pt-16 text-center">
          <div className="text-4xl">👥</div>
          <div className="text-lg font-semibold">フレンド</div>
          <p className="text-sm text-zinc-400">{status === "loading" ? "確認中…" : "フレンドやランキングを使うには、アカウントにログインしてください。"}</p>
          <Link href="/settings" className="rounded-xl bg-sky-500 px-5 py-2 text-sm font-bold text-black">
            設定でログイン・登録
          </Link>
        </div>
      </div>
    );
  }

  const today = dayKey(now);

  return (
    <div className="min-h-screen-tab bg-[#0a0c11] pb-8 text-zinc-100">
      <div className="mx-auto flex max-w-xl flex-col gap-3 p-4">
        <header className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold">フレンド</h1>
          <button
            onClick={() => {
              void navigator.clipboard?.writeText(userId).then(() => setNote("IDをコピーしました"), () => undefined);
            }}
            className="rounded-full bg-white/10 px-3 py-1 text-xs"
            title="コピー"
          >
            あなたのID <span className="font-mono font-semibold text-sky-300">{userId}</span> 📋
          </button>
        </header>

        <nav className="flex gap-1">
          {(
            [
              ["friends", "フレンド"],
              ["battles", "周回勝負"],
              ["ranking", "ランキング"],
            ] as const
          ).map(([k, label]) => (
            <button key={k} onClick={() => { setError(null); setTab(k); }} className={`rounded-full px-4 py-1.5 text-sm ${tab === k ? "bg-sky-500 text-black" : "bg-white/10"}`}>
              {label}
            </button>
          ))}
        </nav>

        {error && <div className="rounded-xl bg-rose-500/15 px-3 py-2 text-sm text-rose-100">{error}</div>}
        {note && (
          <div className="rounded-xl bg-sky-500/15 px-3 py-2 text-sm text-sky-100" onClick={() => setNote(null)}>
            {note}
          </div>
        )}

        {tab === "friends" && (
          <>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!newId.trim()) return;
                setBusy(true);
                addFriend(newId)
                  .then((r) => {
                    setNote(requestNote(r));
                    setNewId("");
                    return refresh();
                  })
                  .catch((err) => setNote(friendlyError(err)))
                  .finally(() => setBusy(false));
              }}
            >
              <input
                value={newId}
                onChange={(e) => setNewId(e.target.value)}
                placeholder="相手のID（フレンドコード）"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className="min-w-0 flex-1 rounded-lg bg-white/5 px-3 py-2 text-sm"
              />
              <button disabled={busy} className="shrink-0 rounded-lg bg-sky-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-50">
                申し込む
              </button>
            </form>
            <FriendRequests onChanged={() => void refresh()} onError={showError} />

            {!friends && !error && <div className="text-sm text-zinc-500">読み込み中…</div>}
            {friends && friends.length <= 1 && <p className="text-xs text-zinc-400">まだフレンドがいません。友達のIDを入れて申し込むか、あなたのIDを教えて申し込んでもらいましょう（相手が承認するか、お互いに申し込むとフレンドになります）。</p>}

            <div className="flex flex-col gap-2">
              {friends?.map((f) => {
                const c = f.card ?? {};
                const fresh = !!c.at && now - c.at < STALE_MS;
                const st = fresh ? (c.status ?? "idle") : "idle";
                const todayMs = c.dayKey === today ? (c.todayMs ?? 0) + (st === "study" ? Math.max(0, now - (c.at ?? now)) : 0) : 0;
                return (
                  <div key={f.id} className={`flex items-center gap-3 rounded-2xl border p-3 ${f.me ? "border-sky-400/40 bg-sky-500/[0.06]" : "border-white/10 bg-white/[0.03]"}`}>
                    <MachineThumb id={f.machine} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold">{f.name}</span>
                        {f.me && <span className="rounded bg-sky-500/30 px-1.5 text-[10px]">あなた</span>}
                      </div>
                      <div className="text-xs">
                        {st === "study" ? (
                          <span className="text-emerald-300">
                            <span className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                            勉強中 {formatDuration(liveSessionMs(c, now))}
                          </span>
                        ) : st === "break" ? (
                          <span className="text-amber-300">休憩中（この回 {formatDuration(c.sessionStudyMs ?? 0)}）</span>
                        ) : (
                          <span className="text-zinc-500">{f.updatedAt ? `最終 ${new Date(f.updatedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}` : "まだ記録なし"}</span>
                        )}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        今日 {formatDuration(todayMs)} ・ 累計 {hours(f.totalMs)}
                      </div>
                    </div>
                    {!f.me &&
                      (confirmRemove === f.id ? (
                        <div className="flex shrink-0 flex-col gap-1">
                          <button
                            onClick={() =>
                              void removeFriend(f.id)
                                .then(() => {
                                  setConfirmRemove(null);
                                  return refresh();
                                })
                                .catch((e) => setNote(friendlyError(e)))
                            }
                            className="rounded-md bg-rose-500 px-2 py-1 text-[11px] font-semibold text-black"
                          >
                            外す
                          </button>
                          <button onClick={() => setConfirmRemove(null)} className="rounded-md bg-white/10 px-2 py-1 text-[11px]">
                            やめる
                          </button>
                        </div>
                      ) : (
                        <button onClick={() => setConfirmRemove(f.id)} className="shrink-0 rounded-md bg-white/5 px-2 py-1 text-[11px] text-zinc-400">
                          …
                        </button>
                      ))}
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-zinc-500">フレンドの様子は30秒ごとに更新されます。勉強中・休憩中は、その人のアプリが保存したときの状態です。</p>
          </>
        )}

        {tab === "battles" && <BattlesPanel onError={showError} />}

        {tab === "ranking" && (
          <>
            <div className="flex items-center gap-1">
              {(
                [
                  ["friends", "フレンド"],
                  ["all", "全体"],
                ] as const
              ).map(([k, label]) => (
                <button key={k} onClick={() => setScope(k)} className={`rounded-full px-3 py-1 text-xs ${scope === k ? "bg-amber-400 text-black" : "bg-white/10"}`}>
                  {label}
                </button>
              ))}
              <span className="ml-auto text-[11px] text-zinc-500">累計の勉強時間</span>
            </div>
            {scope === "all" && rank?.me && <div className="text-xs text-sky-200">あなたは全体の {rank.me} 位</div>}
            {!rank && !error && <div className="text-sm text-zinc-500">読み込み中…</div>}
            <div className="flex flex-col gap-1.5">
              {rank?.rows.map((r) => (
                <div key={r.id} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${r.me ? "bg-sky-500/15 ring-1 ring-sky-400/40" : "bg-white/[0.03]"}`}>
                  <div className={`w-8 text-center font-mono text-lg font-black ${r.rank === 1 ? "text-amber-300" : r.rank === 2 ? "text-zinc-200" : r.rank === 3 ? "text-orange-300" : "text-zinc-500"}`}>{r.rank}</div>
                  <MachineThumb id={r.machine} />
                  <div className="min-w-0 flex-1 truncate font-semibold">{r.name}</div>
                  <div className="font-mono text-sm">{hours(r.totalMs)}</div>
                </div>
              ))}
              {rank && rank.rows.length === 0 && <div className="text-xs text-zinc-500">まだ記録がありません。勉強するとここに載ります。</div>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
