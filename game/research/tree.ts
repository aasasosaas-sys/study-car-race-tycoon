/**
 * Research: spend research points (earned by studying, 0.1 per minute, and from boxes) on small,
 * permanent improvements of the team's know-how. They apply to every machine, on top of the parts.
 * Effects are modest (a few %) so parts and setup still matter; each branch is a chain.
 * Pure data + pure functions (no React).
 */
import type { MachineSpec } from "../machines/types";
import type { Profile } from "../player/profile";

export type ResearchBranch = "motor" | "drive" | "battery" | "chassis" | "aero" | "team" | "master";

export const BRANCH_LABEL: Record<ResearchBranch, string> = {
  motor: "モーター",
  drive: "駆動系",
  battery: "電池",
  chassis: "足回り",
  aero: "空力・軽量化",
  team: "チーム運営",
  master: "総合",
};

export interface ResearchNode {
  id: string;
  branch: ResearchBranch;
  name: string;
  /** what it does, in plain words */
  effect: string;
  /** cost in research points */
  cost: number;
  requires: string[];
  apply: (m: MachineSpec) => MachineSpec;
  /** picture id (defaults to the node id); new steps reuse a picture of their branch */
  image?: string;
  /** team effects that are not the machine: lap prize, research points, pit charging (multipliers, 1 = none) */
  team?: TeamBonus;
}

export interface TeamBonus {
  lapPrize?: number;
  researchGain?: number;
  pitCharge?: number;
}

const same = (m: MachineSpec) => m;

const motor = (m: MachineSpec, f: Partial<MachineSpec["motor"]>) => ({ ...m, motor: { ...m.motor, ...f } });
const battery = (m: MachineSpec, f: Partial<MachineSpec["battery"]>) => ({ ...m, battery: { ...m.battery, ...f } });

export const RESEARCH: ResearchNode[] = [
  // motor
  { id: "r-motor-1", branch: "motor", name: "巻線の研究", effect: "モーターの巻線抵抗 −3%（電流が流れやすく、トルクが上がる）", cost: 3, requires: [], apply: (m) => motor(m, { resistance: m.motor.resistance * 0.97 }) },
  { id: "r-motor-2", branch: "motor", name: "ブラシの慣らし", effect: "モーター内部の摩擦 −10%", cost: 8, requires: ["r-motor-1"], apply: (m) => motor(m, { frictionTorque: m.motor.frictionTorque * 0.9 }) },
  { id: "r-motor-3", branch: "motor", name: "放熱の設計", effect: "モーターの冷え方 +15%（熱でトルクが落ちにくい）", cost: 15, requires: ["r-motor-2"], apply: (m) => motor(m, { cooling: m.motor.cooling * 1.15 }) },
  { id: "r-motor-4", branch: "motor", name: "マグネットの研究", effect: "モーターの回転数 +3%", cost: 30, requires: ["r-motor-3"], apply: (m) => motor(m, { noLoadRpm: m.motor.noLoadRpm * 1.03 }) },
  // drivetrain
  { id: "r-drive-1", branch: "drive", name: "ギアのかみ合わせ調整", effect: "駆動の伝達効率 +1%", cost: 3, requires: [], apply: (m) => ({ ...m, drivetrainEfficiency: m.drivetrainEfficiency + 0.01 }) },
  { id: "r-drive-2", branch: "drive", name: "シャフトの芯出し", effect: "軸受けの抵抗 −10%", cost: 8, requires: ["r-drive-1"], apply: (m) => ({ ...m, bearingLoss: m.bearingLoss * 0.9 }) },
  { id: "r-drive-3", branch: "drive", name: "グリスの研究", effect: "駆動の伝達効率 +1.5%", cost: 15, requires: ["r-drive-2"], apply: (m) => ({ ...m, drivetrainEfficiency: m.drivetrainEfficiency + 0.015 }) },
  // battery
  { id: "r-batt-1", branch: "battery", name: "充電の管理", effect: "電池の内部抵抗 −3%", cost: 3, requires: [], apply: (m) => battery(m, { cellResistance: m.battery.cellResistance * 0.97 }) },
  { id: "r-batt-2", branch: "battery", name: "電池の慣らし", effect: "電池の容量 +4%（長く走れる）", cost: 8, requires: ["r-batt-1"], apply: (m) => battery(m, { capacityMah: m.battery.capacityMah * 1.04 }) },
  { id: "r-batt-3", branch: "battery", name: "温度の管理", effect: "電池の内部抵抗 さらに −5%", cost: 15, requires: ["r-batt-2"], apply: (m) => battery(m, { cellResistance: m.battery.cellResistance * 0.95 }) },
  // chassis
  { id: "r-chassis-1", branch: "chassis", name: "タイヤの皮むき", effect: "転がり抵抗 −5%", cost: 3, requires: [], apply: (m) => ({ ...m, rollingResistance: m.rollingResistance * 0.95 }) },
  { id: "r-chassis-2", branch: "chassis", name: "ローラーの面取り", effect: "ローラーと壁の摩擦 −8%（コーナーで減速しにくい）", cost: 8, requires: ["r-chassis-1"], apply: (m) => ({ ...m, rollerFriction: m.rollerFriction * 0.92 }) },
  { id: "r-chassis-3", branch: "chassis", name: "着地の研究", effect: "着地の衝撃の吸収 +0.08（ジャンプで跳ねにくい）", cost: 15, requires: ["r-chassis-2"], apply: (m) => ({ ...m, damper: Math.min(1, (m.damper ?? 0) + 0.08) }) },
  { id: "r-chassis-4", branch: "chassis", name: "低重心の研究", effect: "重心 −0.4mm（コーナーで飛び出しにくい）", cost: 30, requires: ["r-chassis-3"], apply: (m) => ({ ...m, cgHeight: m.cgHeight - 0.0004 }) },
  // aero / weight
  { id: "r-aero-1", branch: "aero", name: "空力の基礎", effect: "空気抵抗 −4%", cost: 5, requires: [], apply: (m) => ({ ...m, dragArea: m.dragArea * 0.96 }) },
  { id: "r-aero-2", branch: "aero", name: "軽量ビス", effect: "車体 −2g", cost: 10, requires: ["r-aero-1"], apply: (m) => ({ ...m, baseMassKg: Math.max(0.03, m.baseMassKg - 0.002) }) },
  { id: "r-aero-3", branch: "aero", name: "ボディ剛性の研究", effect: "ボディの強さ +10%（加工したボディも割れにくい）", cost: 20, requires: ["r-aero-2"], apply: (m) => ({ ...m, bodyStrength: Math.min(1.2, (m.bodyStrength ?? 1) * 1.1) }) },
  // deeper steps (added 2026-12-01)
  { id: "r-motor-5", branch: "motor", name: "コミュテーターの研磨", effect: "モーター内部の摩擦 さらに −8%・巻線抵抗 −2%", cost: 45, requires: ["r-motor-4"], image: "r-motor-2", apply: (m) => motor(m, { frictionTorque: m.motor.frictionTorque * 0.92, resistance: m.motor.resistance * 0.98 }) },
  { id: "r-motor-6", branch: "motor", name: "高効率モーター理論", effect: "モーターの回転数 さらに +3%", cost: 80, requires: ["r-motor-5"], image: "r-motor-4", apply: (m) => motor(m, { noLoadRpm: m.motor.noLoadRpm * 1.03 }) },
  { id: "r-drive-4", branch: "drive", name: "ギアの歯面研磨", effect: "駆動の伝達効率 +1%・軸受けの抵抗 −8%", cost: 30, requires: ["r-drive-3"], image: "r-drive-1", apply: (m) => ({ ...m, drivetrainEfficiency: m.drivetrainEfficiency + 0.01, bearingLoss: m.bearingLoss * 0.92 }) },
  { id: "r-drive-5", branch: "drive", name: "駆動ロスの徹底解析", effect: "軸受けの抵抗 さらに −12%", cost: 60, requires: ["r-drive-4"], image: "r-drive-2", apply: (m) => ({ ...m, bearingLoss: m.bearingLoss * 0.88 }) },
  { id: "r-batt-4", branch: "battery", name: "リフレッシュ放電", effect: "電池の容量 さらに +4%", cost: 30, requires: ["r-batt-3"], image: "r-batt-2", apply: (m) => battery(m, { capacityMah: m.battery.capacityMah * 1.04 }) },
  { id: "r-batt-5", branch: "battery", name: "セルのマッチング", effect: "電池の内部抵抗 さらに −6%・容量 +2%", cost: 60, requires: ["r-batt-4"], image: "r-batt-3", apply: (m) => battery(m, { cellResistance: m.battery.cellResistance * 0.94, capacityMah: m.battery.capacityMah * 1.02 }) },
  { id: "r-chassis-5", branch: "chassis", name: "ローラーベアリングの調整", effect: "ローラーと壁の摩擦 さらに −10%", cost: 45, requires: ["r-chassis-4"], image: "r-chassis-2", apply: (m) => ({ ...m, rollerFriction: m.rollerFriction * 0.9 }) },
  { id: "r-chassis-6", branch: "chassis", name: "姿勢制御の研究", effect: "着地の衝撃の吸収 +0.06・重心 −0.3mm", cost: 80, requires: ["r-chassis-5"], image: "r-chassis-3", apply: (m) => ({ ...m, damper: Math.min(1, (m.damper ?? 0) + 0.06), cgHeight: m.cgHeight - 0.0003 }) },
  { id: "r-aero-4", branch: "aero", name: "ダウンフォースの研究", effect: "空気抵抗 さらに −4%", cost: 35, requires: ["r-aero-3"], image: "r-aero-1", apply: (m) => ({ ...m, dragArea: m.dragArea * 0.96 }) },
  { id: "r-aero-5", branch: "aero", name: "カーボン強化", effect: "車体 −2g・ボディの強さ +5%", cost: 70, requires: ["r-aero-4"], image: "r-aero-3", apply: (m) => ({ ...m, baseMassKg: Math.max(0.03, m.baseMassKg - 0.002), bodyStrength: Math.min(1.25, (m.bodyStrength ?? 1) * 1.05) }) },
  // team (not the machine): money, research points, pit work
  { id: "r-team-1", branch: "team", name: "スポンサー探し", effect: "周回の賞金 +5%", cost: 10, requires: [], image: "r-master", apply: same, team: { lapPrize: 1.05 } },
  { id: "r-team-2", branch: "team", name: "ピット作業の練習", effect: "ピットでの充電 +10%（早く走りに戻る）", cost: 20, requires: ["r-team-1"], image: "r-batt-1", apply: same, team: { pitCharge: 1.1 } },
  { id: "r-team-3", branch: "team", name: "勉強法の研究", effect: "勉強でたまる研究ポイント +10%", cost: 30, requires: ["r-team-2"], image: "r-motor-1", apply: same, team: { researchGain: 1.1 } },
  { id: "r-team-4", branch: "team", name: "スポンサー契約", effect: "周回の賞金 さらに +10%", cost: 50, requires: ["r-team-3"], image: "r-master", apply: same, team: { lapPrize: 1.1 } },
  { id: "r-team-5", branch: "team", name: "ピットクルーの育成", effect: "ピットでの充電 さらに +15%", cost: 70, requires: ["r-team-4"], image: "r-batt-3", apply: same, team: { pitCharge: 1.15 } },
  { id: "r-team-6", branch: "team", name: "強豪チームの名声", effect: "周回の賞金 さらに +15%", cost: 120, requires: ["r-team-5"], image: "r-master", apply: same, team: { lapPrize: 1.15 } },
  // capstone
  { id: "r-master", branch: "master", name: "総合チューニング", effect: "伝達効率 +1%・巻線抵抗 −2%（全部門の知識をまとめる）", cost: 60, requires: ["r-motor-3", "r-drive-3", "r-batt-3", "r-chassis-3"], apply: (m) => motor({ ...m, drivetrainEfficiency: m.drivetrainEfficiency + 0.01 }, { resistance: m.motor.resistance * 0.98 }) },
];

/**
 * Repeatable research ("極める"): bought again and again, a small step each level, cost rising with the level.
 * A level is stored as one more copy of its id in profile.research, so it syncs and is kept per session like the rest.
 */
export interface LevelResearch {
  id: string;
  name: string;
  /** effect of one level */
  effect: string;
  maxLevel: number;
  /** cost of the next level (level = levels already done) */
  cost: (level: number) => number;
  apply: (m: MachineSpec, level: number) => MachineSpec;
  team?: (level: number) => TeamBonus;
  image: string;
}

export const LEVEL_RESEARCH: LevelResearch[] = [
  { id: "r-lv-motor", name: "モーターの追い込み", effect: "1レベルごとにモーターの回転数 +0.4%", maxLevel: 20, cost: (lv) => 20 + 10 * lv, image: "r-motor-4", apply: (m, lv) => motor(m, { noLoadRpm: m.motor.noLoadRpm * (1 + 0.004 * lv) }) },
  { id: "r-lv-battery", name: "電池の追い込み", effect: "1レベルごとに電池の容量 +0.8%", maxLevel: 20, cost: (lv) => 20 + 10 * lv, image: "r-batt-2", apply: (m, lv) => battery(m, { capacityMah: m.battery.capacityMah * (1 + 0.008 * lv) }) },
  { id: "r-lv-weight", name: "軽量化の追い込み", effect: "1レベルごとに車体 −0.3g", maxLevel: 10, cost: (lv) => 25 + 15 * lv, image: "r-aero-2", apply: (m, lv) => ({ ...m, baseMassKg: Math.max(0.03, m.baseMassKg - 0.0003 * lv) }) },
  { id: "r-lv-prize", name: "賞金アップ交渉", effect: "1レベルごとに周回の賞金 +2%", maxLevel: 20, cost: (lv) => 30 + 15 * lv, image: "r-master", apply: (m) => m, team: (lv) => ({ lapPrize: 1 + 0.02 * lv }) },
];

const BY_ID = new Map(RESEARCH.map((r) => [r.id, r]));
const LEVEL_BY_ID = new Map(LEVEL_RESEARCH.map((r) => [r.id, r]));
export const getResearch = (id: string) => BY_ID.get(id);
export const getLevelResearch = (id: string) => LEVEL_BY_ID.get(id);

/** Levels done of a repeatable research. */
export function researchLevel(done: readonly string[] | undefined, id: string): number {
  return done ? done.filter((x) => x === id).length : 0;
}

/** Team bonuses (multipliers) from the research done. */
export function teamBonus(done: readonly string[] | undefined): Required<TeamBonus> {
  const out = { lapPrize: 1, researchGain: 1, pitCharge: 1 };
  if (!done?.length) return out;
  const add = (b: TeamBonus | undefined) => {
    if (!b) return;
    out.lapPrize *= b.lapPrize ?? 1;
    out.researchGain *= b.researchGain ?? 1;
    out.pitCharge *= b.pitCharge ?? 1;
  };
  const set = new Set(done);
  for (const r of RESEARCH) if (set.has(r.id)) add(r.team);
  for (const r of LEVEL_RESEARCH) {
    const lv = Math.min(r.maxLevel, researchLevel(done, r.id));
    if (lv > 0) add(r.team?.(lv));
  }
  return out;
}

/** Applies completed research (in tree order, so the result does not depend on the order bought). */
export function applyResearch(m: MachineSpec, done: readonly string[] | undefined): MachineSpec {
  if (!done?.length) return m;
  const set = new Set(done);
  let out = m;
  for (const r of RESEARCH) if (set.has(r.id)) out = r.apply(out);
  for (const r of LEVEL_RESEARCH) {
    const lv = Math.min(r.maxLevel, researchLevel(done, r.id));
    if (lv > 0) out = r.apply(out, lv);
  }
  return { ...out, drivetrainEfficiency: Math.min(0.94, out.drivetrainEfficiency) };
}

export type ResearchState = "done" | "available" | "locked";

export function researchState(r: ResearchNode, done: readonly string[]): ResearchState {
  if (done.includes(r.id)) return "done";
  return r.requires.every((x) => done.includes(x)) ? "available" : "locked";
}

export type ResearchResult = { ok: true; profile: Profile } | { ok: false; error: string };

export function doResearch(p: Profile, id: string): ResearchResult {
  const lr = getLevelResearch(id);
  if (lr) {
    const done = p.research ?? [];
    const lv = researchLevel(done, id);
    if (lv >= lr.maxLevel) return { ok: false, error: "最大レベルです" };
    const cost = Math.round(lr.cost(lv) * 10);
    if (p.wallet.researchTenths < cost) return { ok: false, error: "研究ポイントが足りません" };
    return { ok: true, profile: { ...p, research: [...done, id], wallet: { ...p.wallet, researchTenths: p.wallet.researchTenths - cost } } };
  }
  const r = getResearch(id);
  if (!r) return { ok: false, error: "その研究はありません" };
  const done = p.research ?? [];
  const st = researchState(r, done);
  if (st === "done") return { ok: false, error: "研究済みです" };
  if (st === "locked") return { ok: false, error: "先に前の研究を終えてください" };
  const cost = Math.round(r.cost * 10);
  if (p.wallet.researchTenths < cost) return { ok: false, error: "研究ポイントが足りません" };
  return { ok: true, profile: { ...p, research: [...done, id], wallet: { ...p.wallet, researchTenths: p.wallet.researchTenths - cost } } };
}
