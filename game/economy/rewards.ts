import { DAILY_MILESTONES, LIFETIME_MILESTONES, STUDY_REWARD } from "../config/economy";

/**
 * 報酬計算（純粋関数）。
 * 端数は「ミリ単位の累計勉強時間」から常に再計算するため、セッションを分割しても
 * 合計がずれず、同じセッションを二度確定しても重複付与されない（呼び出し側が
 * 確定済みセッションIDを保持する）。
 */

export interface Wallet {
  coins: number;
  /** 研究ポイントは 0.1 単位なので 1/10 ポイントの整数で保持する */
  researchTenths: number;
  medals: number;
}

/** 累計勉強ms → その時点までに得られる累計コイン（切り捨て） */
export function coinsForStudyMs(totalMs: number): number {
  return Math.floor((totalMs / 60_000) * STUDY_REWARD.coinsPerMinute);
}

export function researchTenthsForStudyMs(totalMs: number): number {
  return Math.floor((totalMs / 60_000) * STUDY_REWARD.researchPerMinute * 10);
}

export interface SessionReward {
  coins: number;
  researchTenths: number;
  /** 新たに達成した日次報酬ID */
  dailyUnlocked: string[];
  lifetimeUnlocked: string[];
}

/**
 * 1セッション確定時の報酬。
 * 端数持ち越し：lifetimeBeforeMs（これまでの確定済み累計）を基準に差分を取る。
 */
export function computeSessionReward(params: {
  sessionStudyMs: number;
  lifetimeBeforeMs: number;
  dayBeforeMs: number;
  dailyClaimed: ReadonlySet<string>;
  lifetimeClaimed: ReadonlySet<string>;
}): SessionReward {
  const { sessionStudyMs, lifetimeBeforeMs, dayBeforeMs } = params;
  const after = lifetimeBeforeMs + sessionStudyMs;
  const coins = coinsForStudyMs(after) - coinsForStudyMs(lifetimeBeforeMs);
  const researchTenths = researchTenthsForStudyMs(after) - researchTenthsForStudyMs(lifetimeBeforeMs);

  const dayAfterMin = (dayBeforeMs + sessionStudyMs) / 60_000;
  const dailyUnlocked = DAILY_MILESTONES.filter(
    (m) => dayAfterMin >= m.minutes && !params.dailyClaimed.has(m.id),
  ).map((m) => m.id);

  const lifeHours = after / 3_600_000;
  const lifetimeUnlocked = LIFETIME_MILESTONES.filter(
    (m) => lifeHours >= m.hours && !params.lifetimeClaimed.has(m.id),
  ).map((m) => m.id);

  return { coins, researchTenths, dailyUnlocked, lifetimeUnlocked };
}

/** ローカル日付キー（YYYY-MM-DD）。日次リセットの判定に使う */
export function dayKey(epochMs: number, tzOffsetMinutes = new Date(epochMs).getTimezoneOffset()): string {
  const d = new Date(epochMs - tzOffsetMinutes * 60_000);
  return d.toISOString().slice(0, 10);
}
