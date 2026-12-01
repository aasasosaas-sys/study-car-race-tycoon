/**
 * 勉強タイマー（純粋関数）。
 * 時間は描画フレームではなくイベントのタイムスタンプ（epoch ms）から算出するため、
 * タブがバックグラウンドに回ったり端末がスリープしても正しく計測できる。
 */

export type TimerMode = "free" | "pomodoro";

export interface PomodoroConfig {
  studyMinutes: number;
  breakMinutes: number;
  /** 勉強フェーズ終了時に自動で休憩へ切り替える */
  autoBreak: boolean;
  /** 休憩終了時に自動で勉強を再開する */
  autoResume: boolean;
}

export type StudyEventType = "start" | "pause" | "resume" | "end";

export interface StudyEvent {
  type: StudyEventType;
  at: number;
}

export interface StudySessionLog {
  id: string;
  mode: TimerMode;
  pomodoro?: PomodoroConfig;
  events: StudyEvent[];
  /** research done when the session started: the run uses these, research bought meanwhile counts from the next session */
  research?: string[];
  /** parts equipped when the session started (category → part id) */
  equipped?: Record<string, string>;
  /** parts swapped while running: from `at` on the machine runs with `equipped` (game/catalog.ts sessionMachines) */
  partChanges?: { at: number; equipped: Record<string, string> }[];
}

/** 勉強中か休憩中かの区間 */
export interface Interval {
  kind: "study" | "break";
  start: number;
  end: number;
}

export const DEFAULT_POMODORO: PomodoroConfig = {
  studyMinutes: 25,
  breakMinutes: 5,
  autoBreak: true,
  autoResume: false,
};

export class TimerEventError extends Error {}

/** イベント列の整合性を検証（サーバー確定時にも使う） */
export function validateEvents(events: StudyEvent[], now: number, mode: TimerMode = "free"): void {
  if (events.length === 0 || events[0].type !== "start") {
    throw new TimerEventError("最初のイベントは start である必要があります");
  }
  let running = true;
  let ended = false;
  for (let i = 1; i < events.length; i++) {
    const e = events[i];
    if (e.at < events[i - 1].at) throw new TimerEventError("イベント時刻が逆行しています");
    if (ended) throw new TimerEventError("end の後にイベントがあります");
    if (e.type === "start") throw new TimerEventError("start が重複しています");
    if (e.type === "pause") {
      if (!running) throw new TimerEventError("休憩中に pause はできません");
      running = false;
    } else if (e.type === "resume") {
      // ポモドーロでは自動休憩・再開待ちから抜けるために、手動 pause なしの resume を許可する
      if (running && mode !== "pomodoro") throw new TimerEventError("勉強中に resume はできません");
      running = true;
    } else if (e.type === "end") {
      ended = true;
    }
  }
  if (events[events.length - 1].at > now + 5_000) {
    throw new TimerEventError("未来の時刻のイベントがあります");
  }
}

/**
 * 手動イベントのみから区間を作る（自由タイマー）。
 */
function manualIntervals(events: StudyEvent[], now: number): Interval[] {
  const out: Interval[] = [];
  let kind: "study" | "break" = "study";
  let since = events[0].at;
  for (let i = 1; i < events.length; i++) {
    const e = events[i];
    if (e.at > since) out.push({ kind, start: since, end: e.at });
    since = e.at;
    if (e.type === "pause") kind = "break";
    else if (e.type === "resume") kind = "study";
    else if (e.type === "end") return out;
  }
  if (now > since) out.push({ kind, start: since, end: now });
  return out;
}

/**
 * ポモドーロ：手動イベントに加えて、設定時間の経過による自動切り替えを展開する。
 * 自動切り替えはイベントとして保存せず、設定値から決定的に導出する。
 */
interface PomodoroState {
  intervals: Interval[];
  phase: "study" | "break" | "waiting";
  studyInPhase: number;
  breakElapsed: number;
}

function pomodoroRun(events: StudyEvent[], cfg: PomodoroConfig, now: number): PomodoroState {
  const studyMs = Math.max(1, cfg.studyMinutes) * 60_000;
  const breakMs = Math.max(1, cfg.breakMinutes) * 60_000;
  const out: Interval[] = [];
  const push = (kind: "study" | "break", s: number, e: number) => {
    if (e > s) {
      const last = out[out.length - 1];
      if (last && last.kind === kind && last.end === s) last.end = e;
      else out.push({ kind, start: s, end: e });
    }
  };

  // フェーズ状態
  // waiting = 休憩終了後の手動再開待ち（休憩扱い）。
  // advance() 内の再代入を TS の制御フロー解析が追えないため、初期値で "study" に絞り込まれないよう as で宣言型に揃える。
  let phase = "study" as "study" | "break" | "waiting";
  let phaseStart = events[0].at;
  let studyInPhase = 0; // 現在の勉強フェーズで消化した勉強時間（手動休憩で中断しても持ち越す）
  let manualPaused = false;
  let breakElapsed = 0;

  const advance = (until: number) => {
    let t = phaseStart;
    while (t < until) {
      if (manualPaused || phase === "waiting") {
        push("break", t, until);
        t = until;
      } else if (phase === "study") {
        const remain = studyMs - studyInPhase;
        const segEnd = Math.min(until, t + remain);
        push("study", t, segEnd);
        studyInPhase += segEnd - t;
        t = segEnd;
        if (studyInPhase >= studyMs) {
          studyInPhase = 0;
          phase = cfg.autoBreak ? "break" : "study";
          phaseStart = t;
          if (phase === "break") breakElapsed = 0;
        }
      } else {
        const remain = breakMs - breakElapsed;
        const segEnd = Math.min(until, t + remain);
        push("break", t, segEnd);
        breakElapsed += segEnd - t;
        t = segEnd;
        if (breakElapsed >= breakMs) {
          phase = cfg.autoResume ? "study" : "waiting";
          breakElapsed = 0;
        }
      }
    }
    phaseStart = until;
  };

  for (let i = 1; i < events.length; i++) {
    const e = events[i];
    advance(e.at);
    if (e.type === "end") return { intervals: out, phase, studyInPhase, breakElapsed };
    if (e.type === "pause") {
      manualPaused = true;
    } else if (e.type === "resume") {
      manualPaused = false;
      // 自動休憩中・再開待ちからの手動再開 = 新しい勉強フェーズ
      if (phase === "break" || phase === "waiting") {
        phase = "study";
        studyInPhase = 0;
        breakElapsed = 0;
      }
    }
  }
  advance(now);
  return { intervals: out, phase, studyInPhase, breakElapsed };
}

export function buildIntervals(log: StudySessionLog, now: number): Interval[] {
  if (log.events.length === 0) return [];
  const last = log.events[log.events.length - 1];
  const until = last.type === "end" ? last.at : now;
  if (log.mode === "pomodoro") {
    return pomodoroRun(log.events, log.pomodoro ?? DEFAULT_POMODORO, until).intervals;
  }
  return manualIntervals(log.events, until);
}

export interface TimerSnapshot {
  status: "idle" | "study" | "break" | "ended";
  studyMs: number;
  breakMs: number;
  /** ポモドーロの現在フェーズ残り時間（ms）。自由タイマーでは null */
  phaseRemainingMs: number | null;
  /** 現在のフェーズが自動休憩/再開待ちか（手動休憩と区別） */
  autoBreak: boolean;
  intervals: Interval[];
}

export function snapshot(log: StudySessionLog | null, now: number): TimerSnapshot {
  if (!log || log.events.length === 0) {
    return { status: "idle", studyMs: 0, breakMs: 0, phaseRemainingMs: null, autoBreak: false, intervals: [] };
  }
  const intervals = buildIntervals(log, now);
  let studyMs = 0;
  let breakMs = 0;
  for (const iv of intervals) {
    if (iv.kind === "study") studyMs += iv.end - iv.start;
    else breakMs += iv.end - iv.start;
  }
  const last = log.events[log.events.length - 1];
  if (last.type === "end") {
    return { status: "ended", studyMs, breakMs, phaseRemainingMs: null, autoBreak: false, intervals };
  }
  const manualPaused = last.type === "pause";
  const cur = intervals[intervals.length - 1];
  const status: "study" | "break" = manualPaused ? "break" : cur?.kind ?? "study";
  let phaseRemainingMs: number | null = null;
  let autoBreak = false;
  if (log.mode === "pomodoro") {
    const cfg = log.pomodoro ?? DEFAULT_POMODORO;
    const st = pomodoroRun(log.events, cfg, now);
    if (!manualPaused) {
      if (st.phase === "study") {
        phaseRemainingMs = cfg.studyMinutes * 60_000 - st.studyInPhase;
      } else {
        autoBreak = true;
        phaseRemainingMs = st.phase === "break" ? cfg.breakMinutes * 60_000 - st.breakElapsed : 0;
      }
    }
  }
  return { status, studyMs, breakMs, phaseRemainingMs, autoBreak, intervals };
}

export function formatDuration(ms: number, withHours = true): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return withHours || h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
