/**
 * 経済バランス設定（暫定値）。報酬レートはここだけで管理する。
 * 値を変更した場合は SIM_VERSION とは独立に ECONOMY_VERSION を上げること。
 */
export const ECONOMY_VERSION = 2; // 2: course prize money

export const STUDY_REWARD = {
  /** 勉強1分あたりのコイン */
  coinsPerMinute: 10,
  /** 勉強1分あたりの研究ポイント */
  researchPerMinute: 0.1,
} as const;

/** 日次達成報酬（その日の累計勉強時間で判定） */
export const DAILY_MILESTONES = [
  { id: "daily-15", minutes: 15, reward: { kind: "box", item: "material-box", label: "素材箱" } },
  { id: "daily-30", minutes: 30, reward: { kind: "box", item: "parts-box", label: "パーツ箱" } },
  { id: "daily-60", minutes: 60, reward: { kind: "medal", amount: 1, label: "レースメダル ×1" } },
  { id: "daily-120", minutes: 120, reward: { kind: "box", item: "special-parts-box", label: "特別パーツ箱" } },
] as const;

/** 累計勉強報酬 */
export const LIFETIME_MILESTONES = [
  { id: "life-10h", hours: 10, label: "称号「走り出したエンジニア」" },
  { id: "life-50h", hours: 50, label: "特殊工具「精密ピンバイス」" },
  { id: "life-100h", hours: 100, label: "高級素材「カーボンプレート」" },
  { id: "life-300h", hours: 300, label: "特別設計図" },
  { id: "life-500h", hours: 500, label: "特別ガレージ設備" },
] as const;

export const STARTING_BALANCE = {
  coins: 3000,
  research: 0,
  medals: 0,
} as const;

export type DailyMilestone = (typeof DAILY_MILESTONES)[number];
