"use client";

/**
 * Time attack: 4 laps from a standing start with a full battery, against a ghost (your best, a friend's or a
 * top player's run, shown see-through). The run is the deterministic simulation, so the time only changes
 * when the setup changes. Your best is kept on this device and, signed in, registered online (SQL 004).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { CameraMode, GhostView } from "@/components/race/RaceView";
import LoadingScreen from "@/components/ui/LoadingScreen";
import { useGame } from "@/stores/gameStore";
import { useGraphics } from "@/stores/settingsStore";
import { useCloud } from "@/cloud/sync";
import { getGhost, ghostBoard, submitGhost, type Ghost, type GhostRow } from "@/cloud/social";
import { getCourse, machineFor } from "@/game/catalog";
import { COURSES } from "@/game/circuits/catalog";
import { isCourseUnlocked } from "@/game/circuits/unlock";
import { fitEquipment } from "@/game/parts/compat";
import { LINEUP, machineDisplayName, machineModelUrl } from "@/game/machines/lineup";
import { activeCharger } from "@/game/pit/chargers";
import { SIM_VERSION } from "@/game/config/sim";
import { fmtMs, lapLengthOf, runTimeAttack, traceState, TA_LAPS, type TaResult, type TaTrace } from "@/game/timeattack/run";
import { asset } from "@/lib/assetPath";
import { useRaceAudio } from "@/audio/useRaceAudio";
import { useSoundSettings } from "@/audio/useSoundSettings";
import { courseGeometry } from "@/game/circuits/geometry";

const RaceView = dynamic(() => import("@/components/race/RaceView"), { ssr: false });

type LocalBest = { totalMs: number; lapMs: number[]; machine: string; look: Ghost["look"]; trace: TaTrace; simVersion: number; at: number };
const localKey = (course: string) => `circuit-ta:${course}`;
function readLocal(course: string): LocalBest | null {
  try {
    const b = JSON.parse(localStorage.getItem(localKey(course)) ?? "null") as LocalBest | null;
    return b && b.simVersion === SIM_VERSION ? b : null;
  } catch {
    return null;
  }
}

/** a ghost to race: from the board (online) or my best on this device */
type Opponent = { label: string; totalMs: number; lapMs: number[]; machine: string; look: Ghost["look"]; trace: TaTrace };

const COUNTDOWN_MS = 1500;
const modelFor = (id: string | null) => (id && LINEUP.some((m) => m.id === id) ? id : "machine-001");

export default function TimeAttackScreen() {
  const { hydrated, profile } = useGame();
  const userId = useCloud((s) => s.userId);
  const g = useGraphics();
  const soundOn = useSoundSettings();
  const courses = useMemo(() => COURSES.filter((c) => isCourseUnlocked(c, profile)), [profile]);
  const [courseId, setCourseId] = useState(() => (COURSES.some((c) => c.id === profile.courseId) ? profile.courseId : "training-circuit"));
  const course = useMemo(() => getCourse(courseId), [courseId]);
  const [board, setBoard] = useState<GhostRow[] | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [local, setLocal] = useState<LocalBest | null>(null);
  const [opponent, setOpponent] = useState<Opponent | null>(null);
  const [loadingGhost, setLoadingGhost] = useState<string | null>(null);
  const [run, setRun] = useState<TaResult | null>(null);
  const [phase, setPhase] = useState<"pick" | "play" | "done">("pick");
  const [camMode, setCamMode] = useState<CameraMode>("chase");
  const [submitNote, setSubmitNote] = useState<string | null>(null);
  const [wasBest, setWasBest] = useState(false);
  const startAt = useRef(0);
  /** time since "start" was pressed [ms], for the HUD (the 3D view reads the clock itself every frame) */
  const [clockMs, setClockMs] = useState(0);

  // my best on this device + the online board for the course
  useEffect(() => {
    const t = window.setTimeout(() => {
      setLocal(readLocal(courseId));
      setOpponent(null);
      setBoard(null);
      setBoardError(null);
      if (userId)
        ghostBoard(courseId)
          .then(setBoard)
          .catch((e) => setBoardError(/Could not find|PGRST202|does not exist/i.test((e as Error).message) ? "オンラインの記録はまだ準備中です（SQL 004 が未実行）" : (e as Error).message));
    }, 0);
    return () => window.clearTimeout(t);
  }, [courseId, userId]);

  const machine = useMemo(() => machineFor(profile), [profile]);
  const fitted = useMemo(() => fitEquipment(profile.parts.equipped, profile.machineId, profile.parts.owned).equipped, [profile.parts.equipped, profile.parts.owned, profile.machineId]);
  const lapLength = useMemo(() => lapLengthOf(course), [course]);
  const geometry = useMemo(() => courseGeometry(course), [course]);

  const elapsed = () => performance.now() - startAt.current - COUNTDOWN_MS;
  const myState = useCallback(() => (run ? traceState(run.trace, Math.max(0, elapsed()), lapLength) : null), [run, lapLength]);
  const ghostState = useCallback(() => (opponent ? traceState(opponent.trace, Math.max(0, elapsed()), lapLength) : null), [opponent, lapLength]);

  // HUD refresh while playing; the result screen once both are over the line
  useEffect(() => {
    if (phase !== "play") return;
    const id = window.setInterval(() => {
      setClockMs(performance.now() - startAt.current);
      const end = Math.max(run?.totalMs ?? 0, opponent?.totalMs ?? 0, run?.totalMs == null ? 60_000 : 0);
      if (elapsed() > end + 1500) setPhase("done");
    }, 100);
    return () => window.clearInterval(id);
  }, [phase, run, opponent]);

  useRaceAudio({ enabled: hydrated && soundOn && phase === "play", getState: myState, machine, equipped: profile.parts.equipped, geometry, near: camMode !== "overview" ? 1 : 0.55 });

  const start = () => {
    const r = runTimeAttack(machine, course);
    setRun(r);
    setSubmitNote(null);
    setWasBest(false);
    startAt.current = performance.now();
    setClockMs(0);
    setPhase("play");
    if (r.totalMs == null) return;
    const look = { equipped: fitted as Record<string, string>, paint: profile.machineMods?.[profile.machineId]?.paint };
    const prev = readLocal(courseId);
    if (!prev || r.totalMs < prev.totalMs) {
      const best: LocalBest = { totalMs: r.totalMs, lapMs: r.lapMs, machine: profile.machineId, look, trace: r.trace, simVersion: r.simVersion, at: Date.now() };
      localStorage.setItem(localKey(courseId), JSON.stringify(best));
      setLocal(best);
      setWasBest(true);
    }
    if (userId)
      submitGhost({ course: courseId, totalMs: r.totalMs, lapMs: r.lapMs, machine: profile.machineId, look, trace: r.trace, simVersion: r.simVersion })
        .then((x) => setSubmitNote(x.best ? "オンラインの自己ベストを更新しました（フレンドのゴーストになります）" : `オンラインの自己ベストは ${fmtMs(x.totalMs)} 秒のままです`))
        .catch(() => setSubmitNote("オンラインには登録できませんでした（あとで走り直すと登録されます）"));
    else setSubmitNote("ログインすると記録が登録され、フレンドがあなたのゴーストと勝負できます");
  };

  const pickGhost = (row: GhostRow) => {
    setLoadingGhost(row.id);
    getGhost(courseId, row.id)
      .then((gh) => setOpponent({ label: row.me ? "自分（オンライン）" : row.name, totalMs: gh.totalMs, lapMs: gh.lapMs, machine: modelFor(gh.machine), look: gh.look ?? {}, trace: gh.trace }))
      .catch((e) => setBoardError((e as Error).message))
      .finally(() => setLoadingGhost(null));
  };

  if (!hydrated) return <LoadingScreen label="セーブデータを読み込み中" />;

  if (phase === "pick") {
    return (
      <div className="min-h-screen-tab bg-[#0a0c11] pb-8 text-zinc-100">
        <div className="mx-auto flex max-w-xl flex-col gap-3 p-4">
          <header className="flex items-center justify-between">
            <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
              ← ホーム
            </Link>
            <h1 className="text-lg font-semibold">タイムアタック（{TA_LAPS}周）</h1>
            <span className="w-16" />
          </header>
          <p className="text-xs text-zinc-400">満充電・スタートラインから{TA_LAPS}周のタイムを競います。走りは毎回同じなので、タイムを縮めるにはマシンやパーツのセッティングを変えよう。ゴーストを選ぶと、その記録が半透明のマシンで一緒に走ります。</p>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-zinc-400">コース</span>
            <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="rounded-lg bg-white/5 px-3 py-2">
              {courses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          <div className="rounded-2xl bg-white/5 p-3 text-sm">
            <div className="text-xs text-zinc-400">走るマシン</div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">{machineDisplayName(profile.machineId)}</span>
              <Link href="/garage" className="rounded-md bg-white/10 px-2 py-1 text-xs">
                セッティングを変える
              </Link>
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              自己ベスト（この端末）: <b className="font-mono text-zinc-100">{local ? `${fmtMs(local.totalMs)} 秒` : "まだなし"}</b>
            </div>
          </div>

          <div className="rounded-2xl bg-white/5 p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-xs font-semibold tracking-widest text-sky-300">ゴースト（勝負する相手）</div>
              {opponent && (
                <button onClick={() => setOpponent(null)} className="text-[11px] text-zinc-400 underline">
                  なしにする
                </button>
              )}
            </div>
            <div className="flex flex-col gap-1">
              {local && (
                <button
                  onClick={() => setOpponent({ label: "自己ベスト", totalMs: local.totalMs, lapMs: local.lapMs, machine: modelFor(local.machine), look: local.look, trace: local.trace })}
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${opponent?.label === "自己ベスト" ? "bg-sky-500/25 ring-1 ring-sky-400" : "bg-black/30"}`}
                >
                  <span>自己ベスト（この端末）</span>
                  <span className="font-mono">{fmtMs(local.totalMs)}</span>
                </button>
              )}
              {!userId && <div className="text-xs text-zinc-500">ログインすると、フレンドや全体の上位の記録とも勝負できます。</div>}
              {boardError && <div className="text-xs text-amber-200">{boardError}</div>}
              {userId && !board && !boardError && <div className="text-xs text-zinc-500">記録を読み込み中…</div>}
              {board?.length === 0 && <div className="text-xs text-zinc-500">このコースのオンライン記録はまだありません。最初の記録を作ろう！</div>}
              {board?.map((r) => {
                const on = opponent?.label === (r.me ? "自分（オンライン）" : r.name) && opponent.totalMs === r.totalMs;
                return (
                  <button key={r.id} disabled={loadingGhost === r.id} onClick={() => pickGhost(r)} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${on ? "bg-sky-500/25 ring-1 ring-sky-400" : "bg-black/30"}`}>
                    <span className="w-8 font-mono text-xs text-zinc-400">{r.rank}位</span>
                    <span className="min-w-0 flex-1 truncate">
                      {r.name}
                      {r.me && <span className="ml-1 text-[10px] text-sky-300">あなた</span>}
                      {r.friend && <span className="ml-1 text-[10px] text-emerald-300">フレンド</span>}
                      {r.simVersion !== SIM_VERSION && <span className="ml-1 text-[10px] text-amber-300">旧ルール</span>}
                    </span>
                    <span className="font-mono">{loadingGhost === r.id ? "…" : fmtMs(r.totalMs)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button onClick={start} className="rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 py-3 text-base font-black italic tracking-wide shadow-lg shadow-blue-900/40">
            スタート ›{opponent ? `（vs ${opponent.label}）` : ""}
          </button>
        </div>
      </div>
    );
  }

  // ---- playing / result ----
  const t = Math.max(0, clockMs - COUNTDOWN_MS);
  const me = run ? traceState(run.trace, t, lapLength) : null;
  const finished = run?.totalMs != null && t >= run.totalMs;
  const shownTime = run?.totalMs != null ? Math.min(t, run.totalMs) : t;
  const lapNow = Math.min(TA_LAPS, (me?.lap ?? 0) + (finished ? 0 : 1));
  const counting = phase === "play" && clockMs < COUNTDOWN_MS;
  const doneLaps = run ? run.lapMs.filter((_, i) => run.lapMs.slice(0, i + 1).reduce((a, b) => a + b, 0) <= t) : [];
  const ghostView: GhostView | null = opponent
    ? { modelUrl: asset(machineModelUrl(opponent.machine, g.raceLod)), getState: ghostState, equipped: opponent.look.equipped, paint: opponent.look.paint }
    : null;
  const diff = run?.totalMs != null && opponent ? run.totalMs - opponent.totalMs : null;

  return (
    <div className="relative h-screen-tab overflow-hidden bg-[#0a0c11] text-zinc-100">
      <RaceView
        course={course}
        getState={myState}
        modelUrl={asset(machineModelUrl(profile.machineId, g.raceLod))}
        camMode={camMode}
        graphics={g}
        equipped={fitted}
        paint={profile.machineMods?.[profile.machineId]?.paint}
        work={profile.machineWork?.[profile.machineId]}
        charger={activeCharger(profile.facilities)}
        drive={{ gearRatio: machine.gearRatio, tireRadius: machine.tireRadius }}
        ghost={ghostView}
      />

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
        <div className="rounded-xl bg-black/60 px-3 py-2 backdrop-blur">
          <div className="text-[10px] tracking-widest text-sky-300">TIME ATTACK ・ {course.name}</div>
          <div className="font-mono text-3xl font-bold tabular-nums">{fmtMs(shownTime)}</div>
          <div className="text-xs text-zinc-300">
            LAP {lapNow}/{TA_LAPS}
            {opponent && <span className="ml-2 text-sky-200">vs {opponent.label}（{fmtMs(opponent.totalMs)}）</span>}
          </div>
          <div className="mt-1 flex flex-col gap-0.5 font-mono text-[11px]">
            {doneLaps.map((ms, i) => {
              const d = opponent?.lapMs[i] != null ? ms - opponent.lapMs[i] : null;
              return (
                <div key={i}>
                  L{i + 1} {fmtMs(ms)}
                  {d != null && <span className={d <= 0 ? "text-emerald-300" : "text-rose-300"}> {d <= 0 ? "" : "+"}{fmtMs(d)}</span>}
                </div>
              );
            })}
          </div>
        </div>
        <button onClick={() => setCamMode((m) => (m === "chase" ? "onboard" : m === "onboard" ? "overview" : "chase"))} className="pointer-events-auto rounded-lg bg-black/55 px-3 py-1.5 text-sm backdrop-blur">
          {camMode === "chase" ? "📷 追従" : camMode === "onboard" ? "🎥 車載" : "🗺 全体"}
        </button>
      </div>
      {counting && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="animate-[fadein_0.3s_ease-out_both] text-6xl font-black italic text-white drop-shadow-[0_0_20px_rgba(56,189,248,0.8)]">{clockMs < 750 ? "READY" : "GO!"}</div>
        </div>
      )}

      {phase === "play" && (
        <button onClick={() => setPhase("done")} className="absolute bottom-3 right-3 rounded-lg bg-black/60 px-3 py-1.5 text-xs backdrop-blur">
          結果へ
        </button>
      )}

      {phase === "done" && run && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm animate-[fadein_0.3s_ease-out_both] rounded-2xl border border-sky-400/30 bg-[#0d1220] p-4 text-center">
            <div className="text-xs tracking-widest text-sky-300">{course.name} ・ {TA_LAPS}周</div>
            {run.totalMs == null ? (
              <>
                <div className="mt-1 text-2xl font-black text-rose-300">完走できず</div>
                <div className="text-xs text-zinc-400">{run.lapMs.length}周まで（コースアウト {run.courseOuts}回）。ブレーキやローラーなど、セッティングを見直そう。</div>
              </>
            ) : (
              <>
                <div className="mt-1 font-mono text-4xl font-black">{fmtMs(run.totalMs)}</div>
                {wasBest && <div className="mt-1 text-sm font-bold text-amber-300">🏆 自己ベスト更新！</div>}
                {diff != null && <div className={`text-sm font-semibold ${diff <= 0 ? "text-emerald-300" : "text-rose-300"}`}>{diff <= 0 ? `${opponent!.label} に ${fmtMs(-diff)} 秒差で勝ち！` : `${opponent!.label} に ${fmtMs(diff)} 秒差で負け`}</div>}
                <div className="mt-2 grid grid-cols-4 gap-1 font-mono text-[11px] text-zinc-300">
                  {run.lapMs.map((ms, i) => (
                    <div key={i} className="rounded bg-white/5 py-1">
                      L{i + 1}
                      <br />
                      {fmtMs(ms)}
                    </div>
                  ))}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">最高 {(run.maxSpeed * 3.6).toFixed(1)} km/h ・ コースアウト {run.courseOuts}回</div>
              </>
            )}
            {submitNote && <div className="mt-2 text-[11px] text-sky-200">{submitNote}</div>}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                onClick={() => {
                  startAt.current = performance.now();
                  setClockMs(0);
                  setPhase("play");
                }}
                className="rounded-lg bg-white/10 px-3 py-2 text-xs"
              >
                もう一度見る
              </button>
              <button onClick={() => setPhase("pick")} className="rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-black">
                ゴースト・コースを選ぶ
              </button>
              <Link href="/garage" className="rounded-lg bg-white/10 px-3 py-2 text-xs">
                セッティングを変える
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
