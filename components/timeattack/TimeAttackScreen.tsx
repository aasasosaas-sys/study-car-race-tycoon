"use client";

/**
 * Time attack: 4 laps from a standing start with a full battery, against up to 5 ghosts at once (your best,
 * friends, or the national top 5 — each in their own machine with its parts, paint and body work, shown
 * see-through). The run is the deterministic simulation, so the time only changes when the setup changes.
 * Every best is kept: on this device and, signed in, online (SQL 004 / 005).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import type { CameraMode, GhostView } from "@/components/race/RaceView";
import LoadingScreen from "@/components/ui/LoadingScreen";
import { useProgress } from "@react-three/drei";
import { useGame } from "@/stores/gameStore";
import { useGraphics } from "@/stores/settingsStore";
import { useCloud } from "@/cloud/sync";
import {
  getGhost,
  ghostBoard,
  ghostTop,
  addFriend,
  sharedCourseId,
  sharedCourses,
  sharedGhosts,
  submitGhost,
  type Ghost,
  type GhostLook,
  type GhostRow,
  type SharedCourse,
} from "@/cloud/social";
import { getCourse, machineFor } from "@/game/catalog";
import { COURSES } from "@/game/circuits/catalog";
import { isCourseUnlocked } from "@/game/circuits/unlock";
import { fitEquipment } from "@/game/parts/compat";
import {
  LINEUP,
  machineDisplayName,
  machineModelId,
  machineModelUrl,
} from "@/game/machines/lineup";
import { activeCharger } from "@/game/pit/chargers";
import { SIM_VERSION } from "@/game/config/sim";
import {
  fmtMs,
  lapLengthOf,
  runTimeAttack,
  traceState,
  TA_LAPS,
  type TaResult,
  type TaTrace,
} from "@/game/timeattack/run";
import { asset } from "@/lib/assetPath";
import { useRaceAudio } from "@/audio/useRaceAudio";
import { useSoundSettings } from "@/audio/useSoundSettings";
import { courseGeometry } from "@/game/circuits/geometry";
import TaRecords from "@/components/timeattack/TaRecords";
import GhostSetup from "@/components/timeattack/GhostSetup";
import CoursePublishPanel from "@/components/timeattack/CoursePublishPanel";
import type { Course } from "@/game/circuits/course";

const RaceView = dynamic(() => import("@/components/race/RaceView"), {
  ssr: false,
});

type LocalBest = {
  totalMs: number;
  lapMs: number[];
  machine: string;
  look: GhostLook;
  trace: TaTrace;
  simVersion: number;
  at: number;
};
const localKey = (course: string) => `circuit-ta:${course}`;
function readLocal(course: string): LocalBest | null {
  try {
    const b = JSON.parse(
      localStorage.getItem(localKey(course)) ?? "null",
    ) as LocalBest | null;
    return b && b.simVersion === SIM_VERSION ? b : null;
  } catch {
    return null;
  }
}

/** a ghost to race: from the national top 5 / friends (online) or my best on this device */
type Opponent = {
  key: string;
  label: string;
  totalMs: number;
  lapMs: number[];
  model: string;
  look: GhostLook;
  trace: TaTrace;
};
type TopGhost = Ghost & { me: boolean; rank: number };
const MAX_GHOSTS = 5;
const COUNTDOWN_MS = 1500;

/** the 3D model a ghost is built on (custom machines are built on a lineup body) */
function modelFor(look: GhostLook | undefined, machine: string | null): string {
  for (const id of [look?.model, machine])
    if (id && LINEUP.some((m) => m.id === id)) return id;
  return "machine-001";
}
const toOpponent = (
  key: string,
  label: string,
  gh: Pick<Ghost, "totalMs" | "lapMs" | "machine" | "look" | "trace">,
): Opponent => ({
  key,
  label,
  totalMs: gh.totalMs,
  lapMs: gh.lapMs,
  model: modelFor(gh.look, gh.machine),
  look: gh.look ?? {},
  trace: gh.trace,
});
const notReady = (e: unknown) =>
  /Could not find|PGRST202|does not exist/i.test((e as Error).message)
    ? "オンラインの記録はまだ準備中です（SQL が未実行）"
    : (e as Error).message;

export default function TimeAttackScreen() {
  const { hydrated, profile, recordTimeAttack } = useGame();
  const [view, setView] = useState<"run" | "records">("run");
  const userId = useCloud((s) => s.userId);
  const g = useGraphics();
  const soundOn = useSoundSettings();
  const courses = useMemo(
    () => COURSES.filter((c) => isCourseUnlocked(c, profile)),
    [profile],
  );
  const [courseId, setCourseId] = useState(() =>
    COURSES.some((c) => c.id === profile.courseId)
      ? profile.courseId
      : "training-circuit",
  );
  /** courses published by me and my friends (raced among friends only) */
  const [shared, setShared] = useState<SharedCourse[]>([]);
  const [sharedTick, setSharedTick] = useState(0);
  const isShared = courseId.startsWith("shared-");
  const course = useMemo<Course>(() => {
    if (!courseId.startsWith("shared-")) return getCourse(courseId);
    const sc = shared.find((x) => sharedCourseId(x.id) === courseId);
    return sc
      ? { ...sc.data, id: courseId, name: sc.name }
      : getCourse("training-circuit");
  }, [courseId, shared]);
  const [openSetup, setOpenSetup] = useState<string | null>(null);
  /** friend requests sent from the TOP5 list: account id → result */
  const [friendAsk, setFriendAsk] = useState<Record<string, string>>({});
  const [showPublish, setShowPublish] = useState(false);
  const [board, setBoard] = useState<GhostRow[] | null>(null);
  const [top, setTop] = useState<TopGhost[] | null>(null);
  const [boardError, setBoardError] = useState<string | null>(null);
  const [local, setLocal] = useState<LocalBest | null>(null);
  const [opponents, setOpponents] = useState<Opponent[]>([]);
  const [loadingGhost, setLoadingGhost] = useState<string | null>(null);
  const [run, setRun] = useState<TaResult | null>(null);
  const [phase, setPhase] = useState<"pick" | "play" | "done">("pick");
  const [camMode, setCamMode] = useState<CameraMode>("chase");
  const [submitNote, setSubmitNote] = useState<string | null>(null);
  const [wasBest, setWasBest] = useState(false);
  const startAt = useRef(0);
  /** the current run has been saved (after it was watched to the end) */
  const saved = useRef(true);
  /** time since "start" was pressed [ms], for the HUD (the 3D view reads the clock itself every frame) */
  const [clockMs, setClockMs] = useState(0);

  useEffect(() => {
    if (!userId) return;
    let alive = true;
    sharedCourses()
      .then((list) => alive && setShared(list))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [userId, sharedTick]);

  // my best on this device + the online records for the course
  useEffect(() => {
    const t = window.setTimeout(() => {
      setLocal(readLocal(courseId));
      setOpponents([]);
      setBoard(null);
      setTop(null);
      setBoardError(null);
      if (!userId) return;
      if (courseId.startsWith("shared-")) {
        // a friends' course: only me and my friends, no national board
        setBoard([]);
        sharedGhosts(courseId)
          .then(setTop)
          .catch((e) => setBoardError(notReady(e)));
        return;
      }
      ghostBoard(courseId)
        .then(setBoard)
        .catch((e) => setBoardError(notReady(e)));
      ghostTop(courseId, 5)
        .then(setTop)
        .catch((e) => setBoardError(notReady(e)));
    }, 0);
    return () => window.clearTimeout(t);
  }, [courseId, userId]);

  const machine = useMemo(() => machineFor(profile), [profile]);
  const fitted = useMemo(
    () =>
      fitEquipment(
        profile.parts.equipped,
        profile.machineId,
        profile.parts.owned,
      ).equipped,
    [profile.parts.equipped, profile.parts.owned, profile.machineId],
  );
  const lapLength = useMemo(() => lapLengthOf(course), [course]);
  const geometry = useMemo(() => courseGeometry(course), [course]);

  /** 0 until the 3D view is ready: the countdown and the run start on a drawn picture, not while loading */
  const elapsed = () =>
    startAt.current ? performance.now() - startAt.current - COUNTDOWN_MS : -COUNTDOWN_MS;
  const sceneReady = useRef(false);
  /** a run was started before the 3D view was ready: it begins when the view reports ready */
  const waitingRef = useRef(false);
  const [started, setStarted] = useState(false);
  const startClock = useCallback(() => {
    startAt.current = performance.now();
    setClockMs(0);
    setStarted(true);
  }, []);
  const onSceneReady = useCallback(() => {
    sceneReady.current = true;
    if (waitingRef.current) {
      waitingRef.current = false;
      startClock();
    }
  }, [startClock]);
  const { active: loadActive, progress: rawProgress } = useProgress();
  // downloads done but shaders still compiling: a full bar, not an empty one
  const loadProgress = loadActive ? rawProgress : 100;
  const myState = useCallback(
    () =>
      run ? traceState(run.trace, Math.max(0, elapsed()), lapLength) : null,
    [run, lapLength],
  );

  useRaceAudio({
    enabled: hydrated && soundOn && phase === "play" && started,
    getState: myState,
    machine,
    equipped: profile.parts.equipped,
    geometry,
    near: camMode !== "overview" ? 1 : 0.55,
  });

  const play = () => {
    startAt.current = 0;
    setClockMs(0);
    setStarted(false);
    setPhase("play");
    // the 3D view is still up from the last run (retry from the result): start right away
    if (sceneReady.current) startClock();
    else waitingRef.current = true;
  };
  // the 3D view goes away on the pick screen; the next run waits for it again
  useEffect(() => {
    if (phase === "pick") {
      sceneReady.current = false;
      waitingRef.current = false;
    }
  }, [phase]);

  const start = () => {
    const r = runTimeAttack(machine, course);
    saved.current = false;
    setRun(r);
    setSubmitNote(null);
    setWasBest(false);
    play();
  };

  /**
   * Called once the run has been watched to the end (never earlier: the time is not shown or saved before the
   * machine crosses the line). Every run goes into the records; a best is kept as a ghost here and online.
   */
  function saveRun(r: TaResult) {
    const best = recordTimeAttack(
      courseId,
      r,
      profile.machineId,
      isShared ? course.name : undefined,
    );
    setWasBest(best);
    if (r.totalMs == null) return;
    // the whole look of the machine, so it shows as itself when others race this ghost
    const mods = profile.machineMods?.[profile.machineId];
    const look: GhostLook = {
      equipped: fitted as Record<string, string>,
      paint: mods?.paint,
      nickname: mods?.nickname,
      model: machineModelId(profile.machineId),
      work: profile.machineWork?.[profile.machineId],
      research: profile.research,
    };
    const prev = readLocal(courseId);
    if (!prev || r.totalMs < prev.totalMs) {
      const best: LocalBest = {
        totalMs: r.totalMs,
        lapMs: r.lapMs,
        machine: profile.machineId,
        look,
        trace: r.trace,
        simVersion: r.simVersion,
        at: Date.now(),
      };
      localStorage.setItem(localKey(courseId), JSON.stringify(best));
      setLocal(best);
    }
    if (userId)
      submitGhost({
        course: courseId,
        totalMs: r.totalMs,
        lapMs: r.lapMs,
        machine: profile.machineId,
        look,
        trace: r.trace,
        simVersion: r.simVersion,
      })
        .then((x) =>
          setSubmitNote(
            x.best
              ? isShared
                ? "フレンドの中での自己ベストを更新しました"
                : "オンラインの自己ベストを更新しました（みんなのゴーストとして保存されます）"
              : `オンラインの自己ベストは ${fmtMs(x.totalMs)} 秒のままです`,
          ),
        )
        .catch(() =>
          setSubmitNote(
            "オンラインには登録できませんでした（あとで走り直すと登録されます）",
          ),
        );
    else
      setSubmitNote(
        "ログインすると記録が保存され、全国のプレイヤーがあなたのゴーストと勝負できます",
      );
  }

  // HUD refresh while playing; the result screen once everyone is over the line
  useEffect(() => {
    if (phase !== "play" || !started) return;
    const id = window.setInterval(() => {
      setClockMs(performance.now() - startAt.current);
      const end = Math.max(
        run?.totalMs ?? 0,
        ...opponents.map((o) => o.totalMs),
        run?.totalMs == null ? 60_000 : 0,
      );
      if (elapsed() > end + 1500) {
        if (run && !saved.current) {
          saved.current = true;
          saveRun(run);
        }
        setPhase("done");
      }
    }, 100);
    return () => window.clearInterval(id);
    // saveRun reads the current profile / course; the interval is rebuilt when they change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, started, run, opponents, profile, courseId, userId]);

  const has = (key: string) => opponents.some((o) => o.key === key);
  const toggle = (o: Opponent) =>
    setOpponents((list) =>
      list.some((x) => x.key === o.key)
        ? list.filter((x) => x.key !== o.key)
        : list.length >= MAX_GHOSTS
          ? list
          : [...list, o],
    );
  const pickRow = (row: GhostRow) => {
    const key = `online:${row.id}`;
    const label = row.me ? "自分（オンライン）" : row.name;
    if (has(key))
      return setOpponents((list) => list.filter((x) => x.key !== key));
    const known = top?.find((x) => x.id === row.id);
    if (known) return toggle(toOpponent(key, label, known));
    setLoadingGhost(row.id);
    getGhost(courseId, row.id)
      .then((gh) => toggle(toOpponent(key, label, gh)))
      .catch((e) => setBoardError((e as Error).message))
      .finally(() => setLoadingGhost(null));
  };
  /** race the national top 5 (other players) all at once */
  const raceTop5 = () =>
    setOpponents(
      (top ?? [])
        .filter((x) => !x.me)
        .slice(0, MAX_GHOSTS)
        .map((x) => toOpponent(`online:${x.id}`, `${x.rank}位 ${x.name}`, x)),
    );

  if (!hydrated) return <LoadingScreen label="セーブデータを読み込み中" />;

  if (phase === "pick") {
    const friendRows = board?.filter((r) => r.friend || r.me) ?? [];
    const tabs = (
      <nav className="flex gap-1">
        {(
          [
            ["run", "走る"],
            ["records", "記録"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setView(k)}
            className={`rounded-full px-4 py-1.5 text-sm ${view === k ? "bg-sky-500 text-black" : "bg-white/10"}`}
          >
            {label}
          </button>
        ))}
      </nav>
    );
    if (view === "records")
      return (
        <div className="min-h-screen-tab bg-[#0a0c11] pb-8 text-zinc-100">
          <div className="mx-auto flex max-w-xl flex-col gap-3 p-4">
            <h1 className="text-lg font-semibold">
              タイムアタック（{TA_LAPS}周）
            </h1>
            {tabs}
            <TaRecords
              onRun={(id) => {
                setCourseId(id);
                setView("run");
              }}
            />
          </div>
        </div>
      );
    return (
      <div className="min-h-screen-tab bg-[#0a0c11] pb-8 text-zinc-100">
        <div className="mx-auto flex max-w-xl flex-col gap-3 p-4">
          <h1 className="text-lg font-semibold">
            タイムアタック（{TA_LAPS}周）
          </h1>
          {tabs}
          <p className="text-xs text-zinc-400">
            満充電・スタートラインから{TA_LAPS}
            周のタイムを競います。走りは毎回同じなので、タイムを縮めるにはマシンやパーツのセッティングを変えよう。ゴーストは最大
            {MAX_GHOSTS}
            台まで一緒に走れます（それぞれの改造したマシンのまま、半透明で走ります）。
          </p>

          <label className="flex flex-col gap-1 text-sm">
            <span className="text-xs text-zinc-400">コース</span>
            <select
              value={courseId}
              onChange={(e) => setCourseId(e.target.value)}
              className="rounded-lg bg-white/5 px-3 py-2"
            >
              <optgroup label="公式コース（全国で勝負）">
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
              {shared.length > 0 && (
                <optgroup label="投稿コース（フレンドだけで勝負）">
                  {shared.map((c) => (
                    <option key={c.id} value={sharedCourseId(c.id)}>
                      {c.name}（{c.mine ? "自分" : c.ownerName}）
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>

          <div className="rounded-2xl bg-white/5 p-3 text-sm">
            <div className="text-xs text-zinc-400">走るマシン</div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                {machineDisplayName(profile.machineId)}
              </span>
              <Link
                href="/garage"
                className="rounded-md bg-white/10 px-2 py-1 text-xs"
              >
                セッティングを変える
              </Link>
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              自己ベスト:{" "}
              <b className="font-mono text-zinc-100">
                {profile.timeAttack?.[courseId]?.best
                  ? `${fmtMs(profile.timeAttack[courseId].best!.totalMs)} 秒`
                  : "まだなし"}
              </b>
              {profile.timeAttack?.[courseId] && (
                <span className="ml-2">
                  （挑戦 {profile.timeAttack[courseId].attempts}回）
                </span>
              )}
            </div>
          </div>

          {/* national top 5: always kept (5 different players), each in their own modified machine */}
          {userId && (
            <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/10 to-transparent p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold tracking-widest text-amber-300">
                  {isShared
                    ? "👥 フレンドの記録（このコースはフレンドだけ）"
                    : "🏆 全国TOP5"}
                </div>
                {top && top.some((x) => !x.me) && (
                  <button
                    onClick={raceTop5}
                    className="rounded-lg bg-amber-400 px-3 py-1 text-xs font-bold text-black"
                  >
                    {isShared ? "上位5人と走る" : "全国TOP5と走る"}
                  </button>
                )}
              </div>
              {!top && !boardError && (
                <div className="text-xs text-zinc-500">読み込み中…</div>
              )}
              {top?.length === 0 && (
                <div className="text-xs text-zinc-500">
                  まだ記録がありません。1位になるチャンス！
                </div>
              )}
              <div className="flex flex-col gap-1">
                {top?.map((x) => (
                  <div key={x.id}>
                    <div className="flex items-stretch gap-1">
                      <button
                        onClick={() =>
                          toggle(
                            toOpponent(
                              `online:${x.id}`,
                              x.me
                                ? "自分（オンライン）"
                                : `${x.rank}位 ${x.name}`,
                              x,
                            ),
                          )
                        }
                        className={`flex min-w-0 flex-1 items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${has(`online:${x.id}`) ? "bg-amber-400/25 ring-1 ring-amber-300" : "bg-black/30"}`}
                      >
                        <span
                          className={`w-6 text-center font-mono font-black ${x.rank === 1 ? "text-amber-300" : x.rank === 2 ? "text-zinc-200" : x.rank === 3 ? "text-orange-300" : "text-zinc-500"}`}
                        >
                          {x.rank}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate">
                            {x.name}
                            {x.me && (
                              <span className="ml-1 text-[10px] text-sky-300">
                                あなた
                              </span>
                            )}
                            {x.simVersion !== SIM_VERSION && (
                              <span className="ml-1 text-[10px] text-amber-300">
                                旧ルール
                              </span>
                            )}
                          </span>
                          <span className="block truncate text-[10px] text-zinc-400">
                            {x.look?.nickname ||
                              (LINEUP.find(
                                (m) => m.id === modelFor(x.look, x.machine),
                              )?.name ??
                                "")}
                            {x.look?.work?.ops?.length ? " ・ 加工あり" : ""}
                            {x.look?.paint ? " ・ 塗装" : ""}
                          </span>
                        </span>
                        <span className="font-mono">{fmtMs(x.totalMs)}</span>
                      </button>
                      <button
                        onClick={() =>
                          setOpenSetup(openSetup === x.id ? null : x.id)
                        }
                        className={`shrink-0 rounded-lg px-2 text-[11px] ${openSetup === x.id ? "bg-sky-500 text-black" : "bg-black/30 text-zinc-300"}`}
                        title="セッティングを見る"
                      >
                        ⚙<br />
                        設定
                      </button>
                      {!x.me && !board?.some((r) => r.id === x.id && r.friend) && (
                        <button
                          disabled={!!friendAsk[x.id]}
                          onClick={() => {
                            setFriendAsk((m) => ({ ...m, [x.id]: "…" }));
                            addFriend(x.id)
                              .then((r) => setFriendAsk((m) => ({ ...m, [x.id]: r.friend ? "フレンドになりました" : "申し込みを送りました" })))
                              .catch((e) => setFriendAsk((m) => ({ ...m, [x.id]: e instanceof Error ? e.message : String(e) })));
                          }}
                          className="shrink-0 rounded-lg bg-black/30 px-2 text-[11px] text-emerald-200 disabled:opacity-50"
                          title="フレンド申し込みを送る"
                        >
                          ＋<br />
                          申請
                        </button>
                      )}
                    </div>
                    {friendAsk[x.id] && friendAsk[x.id] !== "…" && (
                      <div className="px-2 pt-0.5 text-[11px] text-emerald-200">{friendAsk[x.id]}</div>
                    )}
                    {openSetup === x.id && (
                      <GhostSetup look={x.look} machine={x.machine} />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-white/5 p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-xs font-semibold tracking-widest text-sky-300">
                一緒に走るゴースト（{opponents.length}/{MAX_GHOSTS}）
              </div>
              {opponents.length > 0 && (
                <button
                  onClick={() => setOpponents([])}
                  className="text-[11px] text-zinc-400 underline"
                >
                  全部外す
                </button>
              )}
            </div>
            {opponents.length > 0 && (
              <div className="mb-2 text-[11px] text-zinc-300">
                {opponents.map((o) => o.label).join(" ・ ")}
              </div>
            )}
            <div className="flex flex-col gap-1">
              {local && (
                <button
                  onClick={() =>
                    toggle({
                      key: "local",
                      label: "自己ベスト",
                      totalMs: local.totalMs,
                      lapMs: local.lapMs,
                      model: modelFor(local.look, local.machine),
                      look: local.look,
                      trace: local.trace,
                    })
                  }
                  className={`flex items-center justify-between rounded-lg px-3 py-2 text-left text-sm ${has("local") ? "bg-sky-500/25 ring-1 ring-sky-400" : "bg-black/30"}`}
                >
                  <span>自己ベスト（この端末）</span>
                  <span className="font-mono">{fmtMs(local.totalMs)}</span>
                </button>
              )}
              {!userId && (
                <div className="text-xs text-zinc-500">
                  ログインすると、全国TOP5やフレンドの記録とも勝負できます。
                </div>
              )}
              {boardError && (
                <div className="text-xs text-amber-200">{boardError}</div>
              )}
              {userId && !board && !boardError && (
                <div className="text-xs text-zinc-500">記録を読み込み中…</div>
              )}
              {friendRows.map((r) => (
                <button
                  key={r.id}
                  disabled={loadingGhost === r.id}
                  onClick={() => pickRow(r)}
                  className={`flex items-center gap-2 rounded-lg px-3 py-2 text-left text-sm ${has(`online:${r.id}`) ? "bg-sky-500/25 ring-1 ring-sky-400" : "bg-black/30"}`}
                >
                  <span className="w-10 font-mono text-xs text-zinc-400">
                    {r.rank}位
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {r.name}
                    {r.me && (
                      <span className="ml-1 text-[10px] text-sky-300">
                        あなた（オンライン）
                      </span>
                    )}
                    {r.friend && (
                      <span className="ml-1 text-[10px] text-emerald-300">
                        フレンド
                      </span>
                    )}
                  </span>
                  <span className="font-mono">
                    {loadingGhost === r.id ? "…" : fmtMs(r.totalMs)}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {userId && (
            <div className="rounded-2xl bg-white/5 p-3">
              <button
                onClick={() => setShowPublish((v) => !v)}
                className="flex w-full items-center justify-between text-left text-xs font-semibold tracking-widest text-sky-300"
              >
                <span>自作コースを投稿する（フレンドと勝負）</span>
                <span>{showPublish ? "▲" : "▼"}</span>
              </button>
              {showPublish && (
                <div className="mt-2">
                  <CoursePublishPanel
                    shared={shared}
                    onChanged={() => setSharedTick((n) => n + 1)}
                  />
                </div>
              )}
            </div>
          )}

          <button
            onClick={start}
            className="rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 py-3 text-base font-black italic tracking-wide shadow-lg shadow-blue-900/40"
          >
            スタート ›
            {opponents.length ? `（ゴースト ${opponents.length}台）` : ""}
          </button>
        </div>
      </div>
    );
  }

  // ---- playing / result ----
  const t = started ? Math.max(0, clockMs - COUNTDOWN_MS) : 0;
  const me = run ? traceState(run.trace, t, lapLength) : null;
  const finished = run?.totalMs != null && t >= run.totalMs;
  const shownTime = run?.totalMs != null ? Math.min(t, run.totalMs) : t;
  const lapNow = Math.min(TA_LAPS, (me?.lap ?? 0) + (finished ? 0 : 1));
  const counting = phase === "play" && started && clockMs < COUNTDOWN_MS;
  const preparing = phase === "play" && !started;
  const doneLaps = run
    ? run.lapMs.filter(
        (_, i) => run.lapMs.slice(0, i + 1).reduce((a, b) => a + b, 0) <= t,
      )
    : [];
  const ghostViews: GhostView[] = opponents.map((o) => ({
    key: o.key,
    // see-through ghosts use the lightest model: up to 5 of them load before the start
    modelUrl: asset(machineModelUrl(o.model, 2)),
    getState: () => traceState(o.trace, Math.max(0, elapsed()), lapLength),
    equipped: o.look.equipped,
    paint: o.look.paint,
    work: o.look.work,
  }));
  // lap splits against the fastest ghost
  const fastest = opponents.length
    ? opponents.reduce((a, b) => (b.totalMs < a.totalMs ? b : a))
    : null;
  // live order on track (distance covered; finished cars by their time) and the final order
  const field = [
    {
      key: "me",
      label: "あなた",
      me: true,
      total: run?.totalMs ?? Infinity,
      dist: me?.distanceM ?? 0,
    },
    ...opponents.map((o) => ({
      key: o.key,
      label: o.label,
      me: false,
      total: o.totalMs,
      dist: traceState(o.trace, t, lapLength).distanceM,
    })),
  ];
  const order = [...field].sort((a, b) => {
    const fa = t >= a.total;
    const fb = t >= b.total;
    if (fa && fb) return a.total - b.total;
    if (fa !== fb) return fa ? -1 : 1;
    return b.dist - a.dist;
  });
  const finalOrder = [...field].sort((a, b) => a.total - b.total);
  const place = finalOrder.findIndex((x) => x.me) + 1;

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
        ghosts={ghostViews}
        onReady={onSceneReady}
      />

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-3">
        <div className="rounded-xl bg-black/60 px-3 py-2 backdrop-blur">
          <div className="text-[10px] tracking-widest text-sky-300">
            TIME ATTACK ・ {course.name}
          </div>
          <div className="font-mono text-3xl font-bold tabular-nums">
            {fmtMs(shownTime)}
          </div>
          <div className="text-xs text-zinc-300">
            LAP {lapNow}/{TA_LAPS}
            {fastest && (
              <span className="ml-2 text-sky-200">
                差は {fastest.label}（{fmtMs(fastest.totalMs)}）と
              </span>
            )}
          </div>
          <div className="mt-1 flex flex-col gap-0.5 font-mono text-[11px]">
            {doneLaps.map((ms, i) => {
              const d =
                fastest?.lapMs[i] != null ? ms - fastest.lapMs[i] : null;
              return (
                <div key={i}>
                  L{i + 1} {fmtMs(ms)}
                  {d != null && (
                    <span
                      className={d <= 0 ? "text-emerald-300" : "text-rose-300"}
                    >
                      {" "}
                      {d <= 0 ? "" : "+"}
                      {fmtMs(d)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <button
            onClick={() =>
              setCamMode((m) =>
                m === "chase"
                  ? "onboard"
                  : m === "onboard"
                    ? "overview"
                    : "chase",
              )
            }
            className="pointer-events-auto rounded-lg bg-black/55 px-3 py-1.5 text-sm backdrop-blur"
          >
            {camMode === "chase"
              ? "📷 追従"
              : camMode === "onboard"
                ? "🎥 車載"
                : "🗺 全体"}
          </button>
          {opponents.length > 0 && (
            <div className="rounded-xl bg-black/60 px-2 py-1.5 text-[11px] backdrop-blur">
              {order.map((x, i) => (
                <div
                  key={x.key}
                  className={`flex gap-2 ${x.me ? "font-bold text-sky-200" : "text-zinc-300"}`}
                >
                  <span className="w-4 text-right font-mono">{i + 1}</span>
                  <span className="max-w-[9rem] truncate">{x.label}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {preparing && (
        <LoadingScreen
          overlay
          progress={loadProgress}
          label={opponents.length ? `マシンとゴースト${opponents.length}台を準備中` : "コースとマシンを準備中"}
        />
      )}
      {counting && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="animate-[popin_0.3s_ease-out_both] text-6xl font-black italic text-white drop-shadow-[0_0_20px_rgba(56,189,248,0.8)]">
            {clockMs < 750 ? "READY" : "GO!"}
          </div>
        </div>
      )}

      {phase === "done" && run && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm animate-[popin_0.3s_ease-out_both] rounded-2xl border border-sky-400/30 bg-[#0d1220] p-4 text-center">
            <div className="text-xs tracking-widest text-sky-300">
              {course.name} ・ {TA_LAPS}周
            </div>
            {run.totalMs == null ? (
              <>
                <div className="mt-1 text-2xl font-black text-rose-300">
                  完走できず
                </div>
                <div className="text-xs text-zinc-400">
                  {run.lapMs.length}周まで（コースアウト {run.courseOuts}
                  回）。ブレーキやローラーなど、セッティングを見直そう。
                </div>
              </>
            ) : (
              <>
                <div className="mt-1 font-mono text-4xl font-black">
                  {fmtMs(run.totalMs)}
                </div>
                {wasBest && (
                  <div className="mt-1 text-sm font-bold text-amber-300">
                    🏆 自己ベスト更新！
                  </div>
                )}
                <div className="mt-2 grid grid-cols-4 gap-1 font-mono text-[11px] text-zinc-300">
                  {run.lapMs.map((ms, i) => (
                    <div key={i} className="rounded bg-white/5 py-1">
                      L{i + 1}
                      <br />
                      {fmtMs(ms)}
                    </div>
                  ))}
                </div>
                <div className="mt-1 text-[11px] text-zinc-500">
                  最高 {(run.maxSpeed * 3.6).toFixed(1)} km/h ・ コースアウト{" "}
                  {run.courseOuts}回
                </div>
              </>
            )}
            {opponents.length > 0 && (
              <div className="mt-2 text-sm font-semibold">
                <span
                  className={place === 1 ? "text-amber-300" : "text-zinc-200"}
                >
                  {place === 1 ? "🥇 " : ""}
                  {field.length}台中 {place}位
                </span>
                <div className="mt-1 flex flex-col gap-0.5 text-left text-xs font-normal">
                  {finalOrder.map((x, i) => (
                    <div
                      key={x.key}
                      className={`flex justify-between gap-2 rounded px-2 py-0.5 ${x.me ? "bg-sky-500/20 text-sky-100" : "text-zinc-300"}`}
                    >
                      <span className="truncate">
                        {i + 1}. {x.label}
                      </span>
                      <span className="shrink-0 font-mono">
                        {fmtMs(Number.isFinite(x.total) ? x.total : null)}
                        {!x.me && run.totalMs != null && (
                          <span
                            className={
                              x.total >= run.totalMs
                                ? "text-emerald-300"
                                : "text-rose-300"
                            }
                          >
                            {" "}
                            {x.total >= run.totalMs ? "-" : "+"}
                            {fmtMs(Math.abs(x.total - run.totalMs))}
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {submitNote && (
              <div className="mt-2 text-[11px] text-sky-200">{submitNote}</div>
            )}
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              <button
                onClick={play}
                className="rounded-lg bg-white/10 px-3 py-2 text-xs"
              >
                もう一度見る
              </button>
              <button
                onClick={() => setPhase("pick")}
                className="rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-black"
              >
                ゴースト・コースを選ぶ
              </button>
              <Link
                href="/garage"
                className="rounded-lg bg-white/10 px-3 py-2 text-xs"
              >
                セッティングを変える
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
