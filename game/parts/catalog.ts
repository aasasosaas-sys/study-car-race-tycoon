/**
 * Swappable parts and how they change the machine (pure data).
 * Categories follow the kinds of tune-up parts sold for real Mini 4WD cars (motors in single- and
 * double-shaft versions, gear sets per chassis layout, tyres by diameter and compound, guide rollers,
 * brake sponges, mass dampers, bearings, reinforcement plates, batteries). Names and numbers are the
 * game's own: tuning estimates for toy-scale machines, not measured data or real product specs.
 */
import { BATTERY_NIMH_2AA, MOTOR_SPEED, MOTOR_STANDARD } from "../machines/catalog";
import type { Chassis } from "../machines/lineup";
import type { BatterySpec, MotorSpec } from "../machines/types";
import { TAMIYA_PARTS } from "./catalogTamiya";
import { scalePrice } from "../config/economy";

export type PartCategory = "body" | "motor" | "gear" | "tire" | "roller" | "brake" | "damper" | "bearing" | "plate" | "battery" | "electric";

export const CATEGORY_LABEL: Record<PartCategory, string> = {
  body: "ボディ",
  motor: "モーター",
  gear: "ギア",
  tire: "タイヤ",
  roller: "ローラー",
  brake: "ブレーキ",
  damper: "マスダンパー",
  bearing: "軸受け",
  plate: "プレート",
  battery: "電池",
  electric: "電気系",
};

interface PartBase {
  id: string;
  category: PartCategory;
  name: string;
  description: string;
  price: number;
  rarity: "common" | "rare" | "epic";
  /** Shop image under /public (generated with the image pipeline), if made */
  image?: string;
  /** Needs a reinforcement plate to mount (wide rollers, heavy dampers) */
  needsPlate?: boolean;
  /** Tamiya item number of the real grade-up part this one is modelled on (reference only) */
  item?: number;
}

export type Part =
  | (PartBase & { category: "motor"; motor: MotorSpec; shaft: Chassis })
  | (PartBase & { category: "gear"; gearRatio: number; efficiency: number; shaft: Chassis })
  | (PartBase & { category: "tire"; diameterMm: number; rollingResistance: number; massKg: number; /** landing absorption */ bounce: number })
  | (PartBase & { category: "roller"; span: number; friction: number; massKg: number })
  | (PartBase & { category: "brake"; brake: number; massKg: number })
  | (PartBase & { category: "damper"; damper: number; massKg: number; cgDelta: number })
  | (PartBase & { category: "bearing"; lossFactor: number; efficiencyBonus: number; massKg: number })
  | (PartBase & { category: "plate"; spanBonus: number; massKg: number })
  | (PartBase & { category: "battery"; battery: BatterySpec })
  | (PartBase & { category: "body"; massKg: number; cgDelta: number; strength: number; look: "solid" | "clear" | "smoke" | "none"; /** multiplies the machine's drag area */ dragFactor?: number })
  /** terminals and cooling: total circuit resistance change [Ω], extra motor cooling */
  | (PartBase & { category: "electric"; resistanceDelta: number; coolingBonus: number; massKg: number });

const motor = (id: string, name: string, noLoadRpm: number, resistance: number, o: Partial<MotorSpec> = {}): MotorSpec => ({
  id,
  name,
  noLoadRpm,
  ratedVoltage: 3.0,
  resistance,
  frictionTorque: 0.00075,
  heatCapacity: 9,
  cooling: 0.16,
  massKg: 0.018,
  ...o,
});

// single-shaft motors
const M_ATOMIC = motor("motor-atomic", "アトミックモーター", 16000, 1.0);
const M_TORQUE = motor("motor-torque", "トルクモーター", 16500, 0.8, { frictionTorque: 0.0008 });
const M_REV = motor("motor-rev", "レブモーター", 18500, 1.05, { frictionTorque: 0.0007 });
const M_LIGHT = motor("motor-light", "ライトダッシュモーター", 19500, 0.95, { frictionTorque: 0.0006 });
const M_POWER = motor("motor-power", "パワーダッシュモーター", 22000, 0.62, { frictionTorque: 0.0008 });
const M_HYPER = motor("motor-hyper", "ハイパーダッシュモーター", 26000, 0.5, { frictionTorque: 0.00078, cooling: 0.15 });
const M_SPRINT = motor("motor-sprint", "スプリントモーター", 28000, 0.55, { frictionTorque: 0.0008, cooling: 0.13 });
// double-shaft (PRO) motors: a little heavier
const pro = (m: MotorSpec, id: string, name: string, o: Partial<MotorSpec> = {}): MotorSpec => ({ ...m, id, name, massKg: m.massKg + 0.002, ...o });
const P_STANDARD = pro(MOTOR_STANDARD, "motor-standard-pro", "ノーマルモーターPRO");
const P_ATOMIC = pro(M_ATOMIC, "motor-atomic-pro", "アトミックモーターPRO");
const P_TORQUE = pro(M_TORQUE, "motor-torque-pro", "トルクモーターPRO");
const P_REV = pro(M_REV, "motor-rev-pro", "レブモーターPRO");
const P_LIGHT = pro(M_LIGHT, "motor-light-pro", "ライトダッシュモーターPRO");
const P_HYPER = pro(M_HYPER, "motor-hyper-pro", "ハイパーダッシュモーターPRO", { noLoadRpm: 21500, resistance: 0.7 });
const P_MACH = pro(M_HYPER, "motor-mach-pro", "マッハダッシュモーターPRO", { noLoadRpm: 24500, resistance: 0.6 });

const BATTERY_HIGH_CAPACITY: BatterySpec = { ...BATTERY_NIMH_2AA, id: "battery-nimh-2500", name: "大容量ニッケル水素 ×2", capacityMah: 2500, cellResistance: 0.045, massKg: 0.06 };
const BATTERY_POWER: BatterySpec = { ...BATTERY_NIMH_2AA, id: "battery-nimh-power", name: "パワーニッケル水素 ×2", capacityMah: 1600, cellResistance: 0.02, massKg: 0.05 };
const BATTERY_LIGHT: BatterySpec = { ...BATTERY_NIMH_2AA, id: "battery-nimh-light", name: "軽量ニッケル水素 ×2", capacityMah: 1300, cellResistance: 0.03, massKg: 0.042 };

const M = (id: string, m: MotorSpec, shaft: Chassis, description: string, price: number, rarity: Part["rarity"] = "common"): Part => ({ id, category: "motor", name: m.name, description, price, rarity, motor: m, shaft });
const G = (id: string, name: string, gearRatio: number, efficiency: number, shaft: Chassis, description: string, price: number, rarity: Part["rarity"] = "common"): Part => ({ id, category: "gear", name, gearRatio, efficiency, shaft, description, price, rarity });

const BASE_PARTS: Part[] = [
  // ---- body shell material (same shape; the shell itself is swapped)
  { id: "body-abs", category: "body", name: "標準ボディ（ABS）", description: "丈夫な標準ボディ。", price: 0, rarity: "common", massKg: 0, cgDelta: 0, strength: 1, look: "solid" },
  { id: "body-clear", category: "body", name: "クリヤーボディ（ポリカ）", description: "薄いポリカーボネート製。軽くて中が透けて見える。軽い分ジャンプで飛ばされやすい。", price: 2400, rarity: "rare", massKg: -0.006, cgDelta: -0.0004, strength: 0.9, look: "clear" },
  {
    id: "body-none",
    category: "body",
    name: "ボディなし（シャーシむき出し）",
    description: "ボディを外して走る。9g軽く重心も下がる。正面の面積は減るが、むき出しのモーターや電池で空気が乱れるので、空気抵抗は約15%減にとどまる。",
    price: 0,
    rarity: "common",
    massKg: -0.009,
    cgDelta: -0.002,
    strength: 1,
    look: "none",
    dragFactor: 0.85,
  },
  { id: "body-smoke", category: "body", name: "スモーククリヤーボディ", description: "うっすら黒いクリヤー。軽さはクリヤーと同じ。", price: 2600, rarity: "rare", massKg: -0.006, cgDelta: -0.0004, strength: 0.9, look: "smoke" },
  // ---- motors: single shaft
  M("motor-standard", MOTOR_STANDARD, "single", "扱いやすく省エネ。最初の1台に。", 0),
  M("motor-atomic", M_ATOMIC, "single", "回転とトルクのバランス型。", 700),
  M("motor-torque", M_TORQUE, "single", "加速と登坂に強い。電流はやや多め。", 1200),
  M("motor-rev", M_REV, "single", "回転数重視で軽く回る。登りは苦手。", 1300),
  M("motor-light", M_LIGHT, "single", "高回転なのに電気を食わない。長時間の勉強向き。", 1700, "rare"),
  M("motor-speed", MOTOR_SPEED, "single", "最高速重視。電池の減りが早い。", 1800, "rare"),
  M("motor-power", M_POWER, "single", "高トルクと高回転を両立。立体コース向き。", 3200, "rare"),
  M("motor-hyper", M_HYPER, "single", "圧倒的な回転数。コーナー対策と電池管理が必須。", 4200, "epic"),
  M("motor-sprint", M_SPRINT, "single", "最高回転。熱に弱いので冷却と電池に注意。", 5200, "epic"),
  // ---- motors: double shaft (PRO)
  M("motor-standard-pro", P_STANDARD, "double", "両軸シャーシ用の標準モーター。", 0),
  M("motor-atomic-pro", P_ATOMIC, "double", "両軸用のバランス型。", 800),
  M("motor-torque-pro", P_TORQUE, "double", "両軸用。加速と登坂に強い。", 1300),
  M("motor-rev-pro", P_REV, "double", "両軸用。軽く回る高回転型。", 1400),
  M("motor-light-pro", P_LIGHT, "double", "両軸用。省エネ高回転。", 1900, "rare"),
  M("motor-hyper-pro", P_HYPER, "double", "両軸用のハイパワー。", 3600, "rare"),
  M("motor-mach-pro", P_MACH, "double", "両軸用の最速モーター。", 5000, "epic"),
  // ---- gears (sets are chassis-specific)
  G("gear-4.0", "標準ギア 4.0:1", 4.0, 0.7, "single", "バランス型。", 0),
  G("gear-4.2", "パワーギア 4.2:1", 4.2, 0.7, "single", "加速・登坂向け。最高速は下がる。", 500),
  G("gear-5.0", "低速トルクギア 5:1", 5.0, 0.7, "single", "急坂も登れる力持ち。最高速はかなり下がる。", 500),
  G("gear-3.7", "ハイスピードギア 3.7:1", 3.7, 0.7, "single", "速度と加速の中間。", 600),
  G("gear-3.5", "超速ギア 3.5:1", 3.5, 0.7, "single", "最高速向け。立ち上がりが鈍い。", 800),
  G("gear-3.7-precision", "精密ギア 3.7:1", 3.7, 0.78, "single", "加工精度が高く損失が少ない。", 2200, "rare"),
  G("gear-4.0-pro", "両軸標準ギア 4:1", 4.0, 0.7, "double", "両軸シャーシ用の標準ギア。", 0),
  G("gear-3.7-pro", "両軸ハイスピードギア 3.7:1", 3.7, 0.7, "double", "両軸用。速度寄り。", 700),
  G("gear-3.5-pro", "両軸超速ギア 3.5:1", 3.5, 0.7, "double", "両軸用の最高速ギア。", 900),
  G("gear-3.5-pro-precision", "両軸精密超速ギア 3.5:1", 3.5, 0.78, "double", "両軸用。精度が高く損失が少ない。", 2600, "epic"),
  // ---- tyres (diameter must clear the body)
  { id: "tire-low", category: "tire", name: "小径ローハイトタイヤ 24mm", description: "重心が下がりコーナーに強い。最高速は落ちる。", price: 700, rarity: "common", diameterMm: 24, rollingResistance: 0.03, massKg: -0.001, bounce: 0 },
  { id: "tire-low-hard", category: "tire", name: "小径ハードタイヤ 24mm", description: "低重心で転がりも軽い。跳ねやすい。", price: 1300, rarity: "rare", diameterMm: 24, rollingResistance: 0.022, massKg: -0.001, bounce: -0.1 },
  { id: "tire-standard", category: "tire", name: "標準ゴムタイヤ 26mm", description: "標準。", price: 0, rarity: "common", diameterMm: 26, rollingResistance: 0.03, massKg: 0, bounce: 0 },
  { id: "tire-hard", category: "tire", name: "ハードタイヤ 26mm", description: "転がり抵抗が小さい。", price: 1100, rarity: "rare", diameterMm: 26, rollingResistance: 0.022, massKg: 0, bounce: -0.05 },
  { id: "tire-sponge", category: "tire", name: "スポンジタイヤ 26mm", description: "着地の衝撃を吸ってジャンプに強い。転がりは重い。", price: 900, rarity: "common", diameterMm: 26, rollingResistance: 0.038, massKg: -0.002, bounce: 0.25 },
  { id: "tire-large", category: "tire", name: "大径タイヤ 28mm", description: "最高速が伸びるが重心が上がる。", price: 900, rarity: "common", diameterMm: 28, rollingResistance: 0.032, massKg: 0.002, bounce: 0 },
  { id: "tire-large-hard", category: "tire", name: "大径ハードタイヤ 28mm", description: "大径で転がりも軽い高速仕様。", price: 1600, rarity: "rare", diameterMm: 28, rollingResistance: 0.024, massKg: 0.002, bounce: -0.08 },
  { id: "tire-xl", category: "tire", name: "特大径タイヤ 31mm", description: "直線最速。重心が高く、入るボディが限られる。", price: 1800, rarity: "rare", diameterMm: 31, rollingResistance: 0.034, massKg: 0.004, bounce: 0 },
  // ---- guide rollers (total width is limited to 105 mm by the race rules)
  { id: "roller-plastic", category: "roller", name: "プラローラー 9mm", description: "安価だが摩擦が大きい。", price: 0, rarity: "common", span: 0.09, friction: 0.09, massKg: -0.002 },
  { id: "roller-bearing", category: "roller", name: "ベアリングローラー 13mm", description: "摩擦が小さい定番。", price: 900, rarity: "common", span: 0.097, friction: 0.06, massKg: 0 },
  { id: "roller-alu-ring", category: "roller", name: "プラリング付きアルミローラー 13mm", description: "壁当たりがやわらかく減速しにくい。", price: 1300, rarity: "common", span: 0.099, friction: 0.045, massKg: 0.001 },
  { id: "roller-2stage", category: "roller", name: "2段アルミローラー", description: "上下2段で壁に乗り上げにくい。", price: 1600, rarity: "rare", span: 0.1, friction: 0.05, massKg: 0.002 },
  { id: "roller-plastic-19", category: "roller", name: "大径プラローラー 19mm", description: "幅が広がりコーナーで安定。要プレート。", price: 800, rarity: "common", span: 0.104, friction: 0.075, massKg: 0.002, needsPlate: true },
  { id: "roller-wide", category: "roller", name: "ワイドアルミローラー 19mm", description: "幅が広くコーナーで安定。要プレート。", price: 2000, rarity: "rare", span: 0.104, friction: 0.05, massKg: 0.003, needsPlate: true },
  { id: "roller-low-friction", category: "roller", name: "低摩擦ワイドローラー 19mm", description: "最高峰の低摩擦。要プレート。", price: 3400, rarity: "epic", span: 0.104, friction: 0.035, massKg: 0.003, needsPlate: true },
  // ---- brakes (rub on slopes, humps and ramps: shorter jumps, slower climbs)
  { id: "brake-none", category: "brake", name: "ブレーキなし", description: "坂で減速しない。ジャンプは飛びやすい。", price: 0, rarity: "common", brake: 0, massKg: 0 },
  { id: "brake-soft", category: "brake", name: "ブレーキスポンジ（弱）", description: "軽くかかる。登りへの影響は小さい。", price: 400, rarity: "common", brake: 0.25, massKg: 0.001 },
  { id: "brake-mid", category: "brake", name: "ブレーキスポンジ（中）", description: "ジャンプをしっかり抑える。", price: 600, rarity: "common", brake: 0.5, massKg: 0.001 },
  { id: "brake-hard", category: "brake", name: "ブレーキスポンジ（強）", description: "強力。急坂で止まりやすい。", price: 800, rarity: "common", brake: 0.8, massKg: 0.001 },
  { id: "brake-carbon-stay", category: "brake", name: "カーボンブレーキステー", description: "効きと軽さを両立。", price: 2200, rarity: "rare", brake: 0.6, massKg: 0 },
  // ---- mass dampers (absorb landings; add mass)
  { id: "damper-none", category: "damper", name: "マスダンパーなし", description: "軽い。着地は跳ねやすい。", price: 0, rarity: "common", damper: 0, massKg: 0, cgDelta: 0 },
  { id: "damper-light", category: "damper", name: "マスダンパー（ライト）", description: "軽めの制振。", price: 700, rarity: "common", damper: 0.35, massKg: 0.005, cgDelta: -0.0002 },
  { id: "damper-heavy", category: "damper", name: "マスダンパー（ヘビー）", description: "強い制振。重い。要プレート。", price: 1400, rarity: "rare", damper: 0.7, massKg: 0.012, cgDelta: -0.0005, needsPlate: true },
  { id: "damper-ball-link", category: "damper", name: "ボールリンクマスダンパー", description: "動いて衝撃を逃がす。要プレート。", price: 2400, rarity: "epic", damper: 0.8, massKg: 0.008, cgDelta: -0.0004, needsPlate: true },
  // ---- bearings / shafts
  { id: "bearing-bushing", category: "bearing", name: "プラ軸受け", description: "標準。", price: 0, rarity: "common", lossFactor: 1, efficiencyBonus: 0, massKg: 0 },
  { id: "bearing-metal", category: "bearing", name: "メタル軸受け", description: "抵抗を少し減らす。", price: 300, rarity: "common", lossFactor: 0.85, efficiencyBonus: 0.01, massKg: 0.001 },
  { id: "bearing-620", category: "bearing", name: "620ボールベアリング", description: "回転抵抗が大きく減る定番。", price: 900, rarity: "common", lossFactor: 0.65, efficiencyBonus: 0.02, massKg: 0.001 },
  { id: "bearing-850", category: "bearing", name: "850ボールベアリング", description: "さらに低抵抗。", price: 1600, rarity: "rare", lossFactor: 0.55, efficiencyBonus: 0.03, massKg: 0.001 },
  { id: "bearing-hollow-set", category: "bearing", name: "中空シャフト＋ベアリングセット", description: "軽くて低抵抗。", price: 2800, rarity: "epic", lossFactor: 0.5, efficiencyBonus: 0.035, massKg: -0.002 },
  // ---- reinforcement plates (mount points for wide rollers and heavy dampers)
  { id: "plate-none", category: "plate", name: "プレートなし", description: "軽い。幅広ローラーと重いダンパーは付けられない。", price: 0, rarity: "common", spanBonus: 0, massKg: 0 },
  { id: "plate-frp", category: "plate", name: "FRP強化プレート", description: "定番。ローラー位置を外に出せる。", price: 500, rarity: "common", spanBonus: 0.003, massKg: 0.004 },
  { id: "plate-frp-wide", category: "plate", name: "FRPワイドプレート", description: "ローラーをさらに外へ。重め。", price: 900, rarity: "common", spanBonus: 0.005, massKg: 0.006 },
  { id: "plate-carbon", category: "plate", name: "カーボン強化プレート", description: "軽くて硬い。", price: 1800, rarity: "rare", spanBonus: 0.004, massKg: 0.0025 },
  // ---- batteries
  { id: "battery-nimh-2aa", category: "battery", name: BATTERY_NIMH_2AA.name, description: "標準の充電池。", price: 0, rarity: "common", battery: BATTERY_NIMH_2AA },
  { id: "battery-nimh-light", category: "battery", name: BATTERY_LIGHT.name, description: "軽いが容量は少なめ。", price: 1200, rarity: "common", battery: BATTERY_LIGHT },
  { id: "battery-nimh-2500", category: "battery", name: BATTERY_HIGH_CAPACITY.name, description: "長持ち。少し重い。", price: 1600, rarity: "rare", battery: BATTERY_HIGH_CAPACITY },
  { id: "battery-nimh-power", category: "battery", name: BATTERY_POWER.name, description: "内部抵抗が小さく電圧が落ちにくい。容量は少なめ。", price: 2400, rarity: "rare", battery: BATTERY_POWER },
  // ---- modelled on the Tamiya grade-up parts line-up (see catalogTamiya.ts)
  ...TAMIYA_PARTS,
];

/** Prices are the catalogue values above × PRICE_SCALE. */
export const PARTS: Part[] = BASE_PARTS.map((p) => ({ ...p, price: scalePrice(p.price) }));

/** Starter parts of the single-shaft layout (the double-shaft layout swaps motor and gear). */
export const STARTER_PARTS: Record<PartCategory, string> = {
  body: "body-abs",
  motor: "motor-standard",
  gear: "gear-4.0",
  tire: "tire-standard",
  roller: "roller-plastic",
  brake: "brake-none",
  damper: "damper-none",
  bearing: "bearing-bushing",
  plate: "plate-none",
  battery: "battery-nimh-2aa",
  electric: "electric-standard",
};

export const STARTER_BY_CHASSIS: Record<Chassis, Record<PartCategory, string>> = {
  single: STARTER_PARTS,
  double: { ...STARTER_PARTS, motor: "motor-standard-pro", gear: "gear-4.0-pro" },
};

/** Every free starter part (owned from the beginning). */
export const FREE_PARTS = PARTS.filter((p) => p.price === 0).map((p) => p.id);

export function getPart(id: string): Part | undefined {
  return PARTS.find((p) => p.id === id);
}

export interface Facility {
  id: "auto-pit-charger";
  name: string;
  description: string;
  price: number;
}

export const FACILITIES: Facility[] = [
  { id: "auto-pit-charger", name: "自動ピット充電器", description: "勉強中に電池が切れても、ピットで急速充電して走りを再開する。", price: 2500 },
];
