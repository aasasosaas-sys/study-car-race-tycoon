"use client";

/**
 * The time-attack records: per course the best 4-lap time with its lap times, the fastest single lap,
 * runs / finishes, the machine, and (signed in) the national rank; then the latest runs over all courses.
 */
import { useEffect, useMemo, useState } from "react";
import { useGame } from "@/stores/gameStore";
import { useCloud } from "@/cloud/sync";
import { ghostBoard } from "@/cloud/social";
import { COURSES } from "@/game/circuits/catalog";
import { getCourse } from "@/game/catalog";
import { isCourseUnlocked } from "@/game/circuits/unlock";
import { machineDisplayName } from "@/game/machines/lineup";
import { fmtMs, TA_LAPS } from "@/game/timeattack/run";
import type { TaRecord } from "@/game/timeattack/records";

const when = (at: number) => new Date(at).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });

export default function TaRecords({ onRun }: { onRun: (courseId: string) => void }) {
  const { profile } = useGame();
  const userId = useCloud((s) => s.userId);
  const records = useMemo(() => profile.timeAttack ?? {}, [profile.timeAttack]);
  // official courses, then friends' shared courses I have run (by the name kept in the record)
  const courses: { id: string; name: string; shared: boolean }[] = [
    ...COURSES.filter((c) => isCourseUnlocked(c, profile) || records[c.id]).map((c) => ({ id: c.id, name: c.name, shared: false })),
    ...Object.entries(records)
      .filter(([id]) => id.startsWith("shared-"))
      .map(([id, r]) => ({ id, name: r.name ?? "投稿コース", shared: true })),
  ];
  const courseName = (id: string) => (id.startsWith("shared-") ? (records[id]?.name ?? "投稿コース") : getCourse(id).name);
  // national ranks only exist for official courses
  const withBest = useMemo(() => Object.entries(records).filter(([id, r]) => r.best && !id.startsWith("shared-")).map(([id]) => id), [records]);
  const [ranks, setRanks] = useState<Record<string, { rank: number; of: number } | null>>({});

  // national rank for the courses I have a time on (one small request per course)
  useEffect(() => {
    if (!userId || withBest.length === 0) return;
    let alive = true;
    for (const id of withBest)
      ghostBoard(id)
        .then((rows) => {
          const me = rows.find((r) => r.me);
          if (alive) setRanks((x) => ({ ...x, [id]: me ? { rank: me.rank, of: Math.max(me.rank, rows.length) } : null }));
        })
        .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId, withBest]);

  const history = Object.entries(records)
    .flatMap(([courseId, r]) => r.history.map((h) => ({ ...h, courseId })))
    .sort((a, b) => b.at - a.at)
    .slice(0, 30);
  const total = Object.values(records).reduce((a, r) => ({ attempts: a.attempts + r.attempts, finishes: a.finishes + r.finishes }), { attempts: 0, finishes: 0 });

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="記録のあるコース" value={`${withBest.length}`} />
        <Stat label="挑戦" value={`${total.attempts}回`} />
        <Stat label="完走" value={`${total.finishes}回`} />
      </div>

      {courses.map((c) => {
        const r: TaRecord | undefined = records[c.id];
        const rk = ranks[c.id];
        return (
          <section key={c.id} className={`rounded-2xl border p-3 ${r?.best ? "border-sky-400/30 bg-sky-500/[0.05]" : "border-white/10 bg-white/[0.02]"}`}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-semibold">
                  {c.name}
                  {c.shared && <span className="ml-1 text-[10px] font-normal text-emerald-300">フレンドの投稿コース</span>}
                </div>
                <div className="text-[11px] text-zinc-500">
                  {r ? `挑戦 ${r.attempts}回 ・ 完走 ${r.finishes}回` : "まだ挑戦していません"}
                  {rk && <span className="ml-1 text-amber-300">・ 全国 {rk.rank}位</span>}
                </div>
              </div>
              <button onClick={() => onRun(c.id)} className="shrink-0 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-black">
                走る ›
              </button>
            </div>
            {r?.best ? (
              <>
                <div className="mt-2 flex items-end justify-between gap-2">
                  <div>
                    <div className="text-[10px] tracking-widest text-sky-300">BEST（{TA_LAPS}周）</div>
                    <div className="font-mono text-3xl font-black tabular-nums">{fmtMs(r.best.totalMs)}</div>
                  </div>
                  <div className="text-right text-[11px] text-zinc-400">
                    {machineDisplayName(r.best.machineId)}
                    <br />
                    {when(r.best.at)}
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-4 gap-1 font-mono text-[11px]">
                  {r.best.lapMs.map((ms, i) => (
                    <div key={i} className={`rounded bg-black/30 py-1 text-center ${r.bestLap && ms === Math.min(...r.best!.lapMs) ? "text-emerald-300" : "text-zinc-300"}`}>
                      L{i + 1}
                      <br />
                      {fmtMs(ms)}
                    </div>
                  ))}
                </div>
                {r.bestLap && (
                  <div className="mt-1 text-[11px] text-zinc-400">
                    最速ラップ <b className="font-mono text-zinc-100">{fmtMs(r.bestLap.ms)}</b>（{machineDisplayName(r.bestLap.machineId)}）
                  </div>
                )}
              </>
            ) : r ? (
              <div className="mt-2 text-xs text-rose-300">まだ完走していません（{r.attempts}回挑戦）</div>
            ) : null}
          </section>
        );
      })}

      <section className="rounded-2xl bg-white/[0.03] p-3">
        <div className="mb-2 text-xs font-semibold tracking-widest text-zinc-300">最近の挑戦</div>
        {history.length === 0 && <div className="text-xs text-zinc-500">まだありません。</div>}
        <div className="flex flex-col gap-1">
          {history.map((h) => (
            <div key={`${h.courseId}-${h.at}`} className="flex items-center gap-2 rounded-lg bg-black/20 px-2 py-1.5 text-xs">
              <span className="w-20 shrink-0 text-zinc-500">{when(h.at)}</span>
              <span className="min-w-0 flex-1 truncate">
                {courseName(h.courseId)} ・ {machineDisplayName(h.machineId)}
              </span>
              <span className={`shrink-0 font-mono ${h.totalMs == null ? "text-rose-300" : h.best ? "font-bold text-amber-300" : ""}`}>
                {h.totalMs == null ? "完走できず" : fmtMs(h.totalMs)}
                {h.best && " 🏆"}
              </span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-[11px] text-zinc-500">記録はセーブデータに入るので、ログインしていれば別の端末にも引き継がれます。タイムアタックは勉強とは関係なく、いつでも走れます。</p>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white/5 px-2 py-2">
      <div className="text-[10px] text-zinc-400">{label}</div>
      <div className="font-mono text-lg font-semibold">{value}</div>
    </div>
  );
}
