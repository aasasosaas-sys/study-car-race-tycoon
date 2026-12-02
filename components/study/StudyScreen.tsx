"use client";

import LoadingScreen from "@/components/ui/LoadingScreen";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import StudyTimeEditor from "./StudyTimeEditor";
import AssetBoundary from "@/components/three/AssetBoundary";
import PartsSwapPanel from "@/components/garage/PartsSwapPanel";
import { useGame } from "@/stores/gameStore";
import { getCourse, machineFor, relayMachineFor, sessionProfile } from "@/game/catalog";
import { activeCharger } from "@/game/pit/chargers";
import { courseGeometry } from "@/game/circuits/geometry";
import { useRaceAudio } from "@/audio/useRaceAudio";
import { fitEquipment } from "@/game/parts/compat";
import { useSoundSettings } from "@/audio/useSoundSettings";
import { resumeAudio } from "@/audio/context";
import { useSettings } from "@/stores/settingsStore";
import { machineModelUrl } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";
import { useGraphics } from "@/stores/settingsStore";
import ModelProgress from "@/components/ui/ModelProgress";
import { useLiveRace } from "@/components/race/useLiveRace";
import { DEFAULT_POMODORO, formatDuration, snapshot, type TimerMode } from "@/game/study/timer";
import type { SimState } from "@/game/simulation/run";

/** What the pit crew is doing (more specific than the mode label). */
function pitLabel(st: SimState, amps: number): string | null {
  if (st.pitAction === "pack") return "予備の電池に積み替え中";
  if (st.pitAction === "car") return "2台目のマシンと交代中";
  if (st.pitAction === "charge") return `ピットで充電中（${amps.toFixed(1)}A）`;
  return null;
}

const RaceView = dynamic(() => import("@/components/race/RaceView"), { ssr: false });
import type { CameraMode } from "@/components/race/RaceView";

const MODE_LABEL: Record<SimState["mode"], string> = {
  run: "走行中",
  "course-out": "コースアウト！ 復帰中",
  "pit-charge": "ピットで充電中",
  "stopped-empty": "電池切れ — 休憩で充電されます",
  "break-charge": "休憩中 — ピットで充電中",
};

function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export default function StudyScreen() {
  const { hydrated, profile, active, lastOutcome, start, pause, resume, end, dismissOutcome } = useGame();
  const [mode, setMode] = useState<TimerMode>("free");
  // ending: ask whether the time is right (a timer left running can be shortened before the result)
  const [ending, setEnding] = useState<null | "ask" | "edit">(null);
  const [partsOpen, setPartsOpen] = useState(false);
  const [camMode, setCamMode] = useState<CameraMode>("chase");
  const follow = camMode !== "overview";
  const now = useNow(250);
  const tick = useLiveRace(active, profile);
  const course = useMemo(() => getCourse(profile.courseId), [profile.courseId]);
  const snap = snapshot(active, now);
  const live = active ? tick(now) : null;
  const [isMobile] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches);
  const g = useGraphics();
  const [fps, setFps] = useState(0);
  const modelUrl = asset(machineModelUrl(profile.machineId, g.raceLod));
  const soundOn = useSoundSettings();
  const setSoundOn = useSettings((x) => x.setSoundOn);
  const machine = useMemo(() => machineFor(sessionProfile(profile, active)), [profile, active]);
  const geometry = useMemo(() => courseGeometry(course), [course]);
  const fitted = useMemo(() => fitEquipment(profile.parts.equipped, profile.machineId, profile.parts.owned).equipped, [profile.parts.equipped, profile.parts.owned, profile.machineId]);
  const charger = activeCharger(profile.facilities);
  const relayId = relayMachineFor(sessionProfile(profile, active)) ? profile.pit.relayMachineId : null;
  const relay = useMemo(
    () =>
      relayId
        ? {
            modelUrl: asset(machineModelUrl(relayId, g.raceLod)),
            equipped: fitEquipment(profile.parts.equipped, relayId, profile.parts.owned).equipped,
            paint: profile.machineMods?.[relayId]?.paint,
            work: profile.machineWork?.[relayId],
          }
        : null,
    [relayId, g.raceLod, profile.parts.equipped, profile.parts.owned, profile.machineMods, profile.machineWork],
  );
  useRaceAudio({ enabled: hydrated && soundOn && !!active, getState: () => (active ? tick(Date.now()) : null), machine, equipped: profile.parts.equipped, geometry, near: follow ? 1 : 0.55 });

  if (!hydrated) {
    return <LoadingScreen label="セーブデータを読み込み中" />;
  }

  const lastEvent = active?.events[active.events.length - 1]?.type;
  const manualPaused = lastEvent === "pause";
  const inAutoBreak = snap.autoBreak;
  const studying = snap.status === "study";

  return (
    <div className="relative flex h-screen-tab flex-col overflow-hidden bg-[#0a0c11] text-zinc-100">
      <div className="relative min-h-0 flex-1">
        <AssetBoundary fallback={<div className="flex h-full items-center justify-center p-6 text-center text-xs text-zinc-400">この端末では3Dのコース表示を出せませんでした。勉強時間と走行（周回・電池）はこのまま記録されます。</div>}>
          <RaceView course={course} getState={() => tick(Date.now())} modelUrl={modelUrl} camMode={camMode} graphics={g} onFps={g.showFps ? setFps : undefined} equipped={fitted} paint={profile.machineMods?.[profile.machineId]?.paint} work={profile.machineWork?.[profile.machineId]} charger={charger} relay={relay} drive={{ gearRatio: machine.gearRatio, tireRadius: machine.tireRadius }} />
        </AssetBoundary>
        <ModelProgress />
        {g.showFps && <div className="pointer-events-none absolute left-3 top-12 rounded bg-black/60 px-2 py-0.5 font-mono text-[11px]">{fps} fps</div>}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <Link href="/" className="pointer-events-auto rounded-lg bg-black/55 px-3 py-1.5 text-sm backdrop-blur">
            ← ホーム
          </Link>
          <div className="ml-auto mr-2 flex">
            <button
              aria-label={soundOn ? "音を消す" : "音を出す"}
              onClick={() => {
                resumeAudio();
                setSoundOn(!soundOn);
              }}
              className="pointer-events-auto rounded-lg bg-black/55 px-3 py-1.5 text-sm backdrop-blur"
            >
              {soundOn ? "🔊" : "🔇"}
            </button>
          </div>
          <button onClick={() => setCamMode((m) => (m === "chase" ? "onboard" : m === "onboard" ? "overview" : "chase"))} className="pointer-events-auto rounded-lg bg-black/55 px-3 py-1.5 text-sm backdrop-blur">
            {camMode === "chase" ? "📷 追従" : camMode === "onboard" ? "🎥 車載" : "🗺 全体"}
          </button>
        </div>
        {live && (
          <div className="pointer-events-none absolute bottom-2 left-2 right-2 grid grid-cols-4 gap-1 text-center text-[11px] sm:left-auto sm:w-[420px]">
            <Stat label="周回" value={`${live.lap}`} />
            <Stat label="ベスト" value={live.bestLapS ? `${live.bestLapS.toFixed(2)}s` : "-"} />
            <Stat label="速度" value={`${(live.v * 3.6).toFixed(1)}km/h`} />
            <Stat label="電池" value={`${Math.round(live.soc * 100)}%`} warn={live.soc < 0.15} />
          </div>
        )}
      </div>

      <div className="border-t border-white/10 bg-black/40 p-4 backdrop-blur">
        <div className="mx-auto flex max-w-xl flex-col gap-3">
          <div className="flex items-end justify-between">
            <div>
              <div className="text-xs text-zinc-400">{active ? (studying ? "勉強中" : inAutoBreak ? "休憩（自動）" : "休憩中") : "準備OK"}</div>
              <div className="font-mono text-5xl font-semibold tabular-nums tracking-tight">{formatDuration(snap.studyMs)}</div>
              {snap.phaseRemainingMs !== null && (
                <div className="text-xs text-sky-300">
                  {inAutoBreak ? "休憩の残り" : "この勉強の残り"} {formatDuration(snap.phaseRemainingMs, false)}
                </div>
              )}
            </div>
            <div className="text-right text-xs text-zinc-400">
              <div>休憩 {formatDuration(snap.breakMs, false)}</div>
              {live && <div className={live.mode === "run" ? "text-emerald-300" : "text-amber-300"}>{pitLabel(live, charger.amps) ?? MODE_LABEL[live.mode]}</div>}
              {live && live.spareSoc.length > 0 && <div>予備電池 {live.spareSoc.map((s) => `${Math.round(s * 100)}%`).join(" / ")}</div>}
              {live && live.idleSoc !== null && <div>待機中のマシン {Math.round(live.idleSoc * 100)}%</div>}
            </div>
          </div>

          {!active ? (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2 text-sm">
                {(["free", "pomodoro"] as TimerMode[]).map((m) => (
                  <button key={m} onClick={() => setMode(m)} className={`flex-1 rounded-lg px-3 py-2 ${mode === m ? "bg-sky-500 text-black" : "bg-white/10"}`}>
                    {m === "pomodoro" ? `ポモドーロ ${DEFAULT_POMODORO.studyMinutes}/${DEFAULT_POMODORO.breakMinutes}分` : "自由タイマー"}
                  </button>
                ))}
              </div>
              <button onClick={() => { resumeAudio(); start(mode); }} className="rounded-xl bg-emerald-400 py-3 text-lg font-semibold text-black">
                勉強スタート
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
            <button onClick={() => setPartsOpen(true)} className="rounded-xl bg-white/10 py-2 text-sm">
              🔧 パーツ交換（交換したときから新しいパーツで走ります）
            </button>
            <div className="flex gap-2">
              {manualPaused || inAutoBreak ? (
                <button onClick={resume} className="flex-1 rounded-xl bg-emerald-400 py-3 font-semibold text-black">
                  勉強を再開
                </button>
              ) : (
                <button onClick={pause} className="flex-1 rounded-xl bg-white/15 py-3 font-semibold">
                  休憩する
                </button>
              )}
              <button onClick={() => setEnding("ask")} className="flex-1 rounded-xl bg-rose-500/90 py-3 font-semibold">
                終了して結果へ
              </button>
            </div>
            </div>
          )}
        </div>
      </div>

      {partsOpen && active && (
        <div className="absolute inset-x-0 bottom-0 z-20 max-h-[75%] overflow-y-auto rounded-t-2xl bg-[#11151d]/95 p-3 shadow-xl backdrop-blur" role="dialog" aria-label="パーツ交換">
          <PartsSwapPanel onClose={() => setPartsOpen(false)} />
        </div>
      )}

      {ending && active && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-label="勉強を終了">
          <div className="w-full max-w-sm rounded-2xl bg-[#11151d] p-5 shadow-xl">
            <div className="mb-2 text-lg font-semibold">勉強を終了しますか？</div>
            {ending === "ask" ? (
              <div className="flex flex-col gap-2">
                <div className="text-sm text-zinc-300">
                  今回の勉強時間 <span className="font-mono">{formatDuration(snap.studyMs)}</span>
                </div>
                <button onClick={() => { setEnding(null); end(); }} className="rounded-xl bg-rose-500/90 py-2.5 font-semibold">
                  この時間で終了
                </button>
                <button onClick={() => setEnding("edit")} className="rounded-xl bg-white/10 py-2.5 text-sm">
                  付けっぱなしだった（時間を直して終了）
                </button>
                <button onClick={() => setEnding(null)} className="py-1 text-xs text-zinc-400">
                  まだ続ける
                </button>
              </div>
            ) : (
              <StudyTimeEditor
                currentMs={snap.studyMs}
                confirmLabel="この時間で終了"
                note="直した時間のところで終了したことになり、走行・周回・報酬もその時間で計算されます。"
                onCancel={() => setEnding("ask")}
                onSubmit={(ms) => { setEnding(null); end(ms); }}
              />
            )}
          </div>
        </div>
      )}

      {lastOutcome && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#11151d] p-5 shadow-xl">
            <div className="text-xs tracking-widest text-sky-300">RESULT</div>
            <div className="mb-3 text-2xl font-semibold">おつかれさま！</div>
            <dl className="grid grid-cols-2 gap-y-1 text-sm">
              <dt className="text-zinc-400">勉強時間</dt>
              <dd className="text-right font-mono">{formatDuration(lastOutcome.record.studyMs)}</dd>
              <dt className="text-zinc-400">周回数</dt>
              <dd className="text-right font-mono">{lastOutcome.record.laps} 周</dd>
              <dt className="text-zinc-400">ベストラップ</dt>
              <dd className="text-right font-mono">{lastOutcome.record.bestLapS ? `${lastOutcome.record.bestLapS.toFixed(2)} 秒` : "-"}</dd>
              <dt className="text-zinc-400">走行距離</dt>
              <dd className="text-right font-mono">{lastOutcome.record.distanceM.toFixed(0)} m</dd>
              <dt className="text-zinc-400">コースアウト</dt>
              <dd className="text-right font-mono">{lastOutcome.record.courseOuts} 回</dd>
            </dl>
            <div className="mt-3 rounded-xl bg-white/5 p-3 text-sm">
              <div className="flex justify-between">
                <span>コイン</span>
                <span className="font-semibold text-amber-300">+{lastOutcome.record.coins}</span>
              </div>
              {lastOutcome.record.studyCoins !== undefined && (
                <div className="mb-1 ml-3 text-xs text-zinc-400">
                  <div className="flex justify-between">
                    <span>勉強報酬</span>
                    <span className="font-mono">+{lastOutcome.record.studyCoins}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>
                      {lastOutcome.record.prizeLaps !== undefined
                        ? `周回賞金（${lastOutcome.record.prizeLaps}周 × ${(lastOutcome.record.coinsPerLap ?? 0).toFixed(2)}）`
                        : `コース賞金（×${(lastOutcome.record.prizeMultiplier ?? 1).toFixed(2)}・完走率 ${Math.round((lastOutcome.record.cleanRatio ?? 0) * 100)}%）`}
                    </span>
                    <span className="font-mono">+{lastOutcome.record.prizeCoins ?? 0}</span>
                  </div>
                </div>
              )}
              <div className="flex justify-between">
                <span>研究ポイント</span>
                <span className="font-semibold text-sky-300">+{(lastOutcome.record.researchTenths / 10).toFixed(1)}</span>
              </div>
              {lastOutcome.unlockedLabels.length > 0 && (
                <div className="mt-2 border-t border-white/10 pt-2">
                  <div className="text-xs text-zinc-400">達成報酬</div>
                  {lastOutcome.unlockedLabels.map((l) => (
                    <div key={l}>🎁 {l}</div>
                  ))}
                </div>
              )}
            </div>
            <button onClick={dismissOutcome} className="mt-4 w-full rounded-xl bg-sky-500 py-2.5 font-semibold text-black">
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-lg bg-black/60 px-2 py-1 backdrop-blur">
      <div className="text-zinc-400">{label}</div>
      <div className={`font-mono text-sm ${warn ? "text-rose-300" : ""}`}>{value}</div>
    </div>
  );
}
