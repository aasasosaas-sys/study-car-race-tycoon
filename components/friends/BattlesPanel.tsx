"use client";

/**
 * 2-day lap battles: start one with friends on a course; everyone's study-driven laps on that course count
 * for 48 hours. Standings = laps of finished sessions (sent at the end of each session) + laps running now.
 */
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createBattle, liveBattleLaps, listFriends, myBattles, type Battle, type Friend } from "@/cloud/social";
import { useGame } from "@/stores/gameStore";
import { COURSES } from "@/game/circuits/catalog";
import { getCourse } from "@/game/catalog";
import { isCourseUnlocked } from "@/game/circuits/unlock";
import { formatDuration } from "@/game/study/timer";
import BattlePushToggle from "./BattlePushToggle";

function remaining(ms: number): string {
  if (ms <= 0) return "終了";
  const h = Math.floor(ms / 3600_000);
  const m = Math.floor((ms % 3600_000) / 60_000);
  return h >= 1 ? `残り ${h}時間${m}分` : `残り ${m}分`;
}
const fmtLaps = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export default function BattlesPanel({ onError }: { onError: (e: unknown) => void }) {
  const router = useRouter();
  const { profile, active, selectBattleCourse } = useGame();
  const [battles, setBattles] = useState<Battle[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [course, setCourse] = useState(profile.courseId);
  const [title, setTitle] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setBattles(await myBattles());
    } catch (e) {
      onError(e);
    }
  }, [onError]);

  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0);
    const poll = window.setInterval(() => void refresh(), 30_000);
    const tick = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [refresh]);

  const courses = COURSES.filter((c) => isCourseUnlocked(c, profile));

  const open = () => {
    setCreating(true);
    if (!courses.some((c) => c.id === course)) setCourse(courses[0]?.id ?? "training-circuit");
    listFriends()
      .then((f) => setFriends(f.filter((x) => !x.me)))
      .catch(onError);
  };

  const runOn = (b: Battle) => {
    const err = selectBattleCourse(b.course);
    if (err) setNote(err);
    else router.push("/race?step=machine");
  };

  return (
    <div className="flex flex-col gap-3">
      <p className="text-xs text-zinc-400">
        フレンドと同じコースで2日間（48時間）、勉強で走った周回数を競います。そのコースで勉強した分だけが数えられます（勉強を終えたときに送られ、走行中の分も1分ごとに表示されます）。
      </p>
      <BattlePushToggle />
      {note && (
        <div className="rounded-xl bg-amber-500/15 px-3 py-2 text-sm text-amber-100" onClick={() => setNote(null)}>
          {note}
        </div>
      )}

      {!creating ? (
        <button onClick={open} className="self-start rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 px-4 py-2 text-sm font-bold text-black">
          ＋ 新しい周回勝負
        </button>
      ) : (
        <form
          className="flex flex-col gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/[0.06] p-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            createBattle(course, title.trim(), picked)
              .then(() => {
                setCreating(false);
                setPicked([]);
                setTitle("");
                setNote("勝負が始まりました！ 48時間後に結果が出ます");
                return refresh();
              })
              .catch((err) => setNote((err as Error).message))
              .finally(() => setBusy(false));
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-xs text-zinc-400">コース（自分が解放したコースから選べます。フレンドは解放していなくても走れます）</span>
            <select value={course} onChange={(e) => setCourse(e.target.value)} className="rounded-lg bg-black/40 px-3 py-2">
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <input value={title} maxLength={30} onChange={(e) => setTitle(e.target.value)} placeholder="勝負の名前（なくてもOK）" className="rounded-lg bg-black/40 px-3 py-2" />
          <div className="text-xs text-zinc-400">一緒に走るフレンド（7人まで）</div>
          <div className="flex flex-wrap gap-2">
            {friends.length === 0 && <span className="text-xs text-zinc-500">フレンドがいません。先にフレンドを追加してください。</span>}
            {friends.map((f) => {
              const on = picked.includes(f.id);
              return (
                <button
                  type="button"
                  key={f.id}
                  onClick={() => setPicked((p) => (on ? p.filter((x) => x !== f.id) : p.length >= 7 ? p : [...p, f.id]))}
                  className={`rounded-full px-3 py-1 text-xs ${on ? "bg-amber-400 font-semibold text-black" : "bg-white/10"}`}
                >
                  {on ? "✓ " : ""}
                  {f.name}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <button disabled={busy || picked.length === 0} className="rounded-lg bg-amber-400 px-4 py-2 font-bold text-black disabled:opacity-40">
              48時間の勝負を始める
            </button>
            <button type="button" onClick={() => setCreating(false)} className="rounded-lg bg-white/10 px-4 py-2">
              やめる
            </button>
          </div>
        </form>
      )}

      {!battles && <div className="text-sm text-zinc-500">読み込み中…</div>}
      {battles && battles.length === 0 && !creating && <div className="text-xs text-zinc-500">まだ勝負はありません。</div>}

      {battles?.map((b) => {
        const end = Date.parse(b.endsAt);
        const over = now >= end;
        const rows = b.members
          .map((m) => ({ m, live: over ? 0 : liveBattleLaps(m, b, now) }))
          .map((x) => ({ ...x, total: x.m.laps + x.live }))
          .sort((a, c) => c.total - a.total);
        const top = rows[0]?.total ?? 0;
        const onCourse = profile.courseId === b.course;
        return (
          <section key={b.id} className={`rounded-2xl border p-3 ${over ? "border-white/10 bg-white/[0.02]" : "border-amber-400/30 bg-gradient-to-br from-amber-500/10 to-transparent"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-semibold">{b.title || `${getCourse(b.course).name} 周回勝負`}</div>
                <div className="text-[11px] text-zinc-400">
                  {getCourse(b.course).name} ・ {new Date(b.startsAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })} から48時間
                </div>
              </div>
              <div className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${over ? "bg-white/10 text-zinc-300" : "bg-amber-400 text-black"}`}>{remaining(end - now)}</div>
            </div>
            <div className="mt-2 flex flex-col gap-1">
              {rows.map(({ m, live, total }, i) => (
                <div key={m.id} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm ${m.me ? "bg-sky-500/15" : "bg-black/20"}`}>
                  <span className={`w-6 text-center font-mono font-black ${i === 0 && total > 0 ? "text-amber-300" : "text-zinc-500"}`}>{over && i === 0 && total > 0 ? "👑" : i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{m.name}</span>
                  <span className="text-[11px] text-zinc-400">{formatDuration(m.studyMs)}</span>
                  <span className="w-24 text-right font-mono">
                    <b>{fmtLaps(m.laps)}</b>
                    {live > 0 && <span className="text-emerald-300"> ＋{live}</span>} 周
                  </span>
                </div>
              ))}
              {rows.length > 0 && top === 0 && !over && <div className="text-[11px] text-zinc-500">まだ誰も走っていません。勉強して先に周回を稼ごう！</div>}
            </div>
            {!over && (
              <div className="mt-2 flex items-center gap-2">
                {onCourse ? (
                  <span className="text-[11px] text-emerald-300">✓ いまのコースはこの勝負のコースです{active ? "（走行中の周回が数えられています）" : ""}</span>
                ) : active ? (
                  <span className="text-[11px] text-amber-200">走行中は別のコースのため数えられません。終わったらこのコースに切り替えてください</span>
                ) : (
                  <button onClick={() => runOn(b)} className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-bold text-black">
                    このコースで走る ›
                  </button>
                )}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
