/**
 * Swappable parts and how they change the machine (pure data).
 * Values are tuning estimates for toy-scale machines, not measured data.
 */
import { BATTERY_NIMH_2AA, MOTOR_SPEED, MOTOR_STANDARD } from "../machines/catalog";
import type { BatterySpec, MotorSpec } from "../machines/types";

export type PartCategory = "motor" | "gear" | "tire" | "roller" | "battery";

export const CATEGORY_LABEL: Record<PartCategory, string> = {
  motor: "モーター",
  gear: "ギア",
  tire: "タイヤ",
  roller: "ローラー",
  battery: "電池",
};

interface PartBase {
  id: string;
  category: PartCategory;
  name: string;
  description: string;
  price: number;
  rarity: "common" | "rare" | "epic";
}

export type Part =
  | (PartBase & { category: "motor"; motor: MotorSpec })
  | (PartBase & { category: "gear"; gearRatio: number; efficiency: number })
  | (PartBase & { category: "tire"; radius: number; rollingResistance: number; massKg: number })
  | (PartBase & { category: "roller"; span: number; friction: number; massKg: number })
  | (PartBase & { category: "battery"; battery: BatterySpec });

const MOTOR_TORQUE: MotorSpec = {
  id: "motor-torque",
  name: "トルクモーター",
  noLoadRpm: 16500,
  ratedVoltage: 3.0,
  resistance: 0.8,
  frictionTorque: 0.0008,
  heatCapacity: 9,
  cooling: 0.16,
  massKg: 0.018,
};

const MOTOR_HYPER: MotorSpec = {
  id: "motor-hyper",
  name: "ハイパーダッシュモーター",
  noLoadRpm: 26000,
  ratedVoltage: 3.0,
  resistance: 0.5,
  frictionTorque: 0.00078,
  heatCapacity: 9,
  cooling: 0.15,
  massKg: 0.018,
};

const BATTERY_HIGH_CAPACITY: BatterySpec = { ...BATTERY_NIMH_2AA, id: "battery-nimh-2500", name: "大容量ニッケル水素 ×2", capacityMah: 2500, cellResistance: 0.045, massKg: 0.06 };
const BATTERY_POWER: BatterySpec = { ...BATTERY_NIMH_2AA, id: "battery-nimh-power", name: "パワーニッケル水素 ×2", capacityMah: 1600, cellResistance: 0.02, massKg: 0.05 };

export const PARTS: Part[] = [
  // motors
  { id: "motor-standard", category: "motor", name: MOTOR_STANDARD.name, description: "扱いやすく省エネ。最初の1台に。", price: 0, rarity: "common", motor: MOTOR_STANDARD },
  { id: "motor-torque", category: "motor", name: MOTOR_TORQUE.name, description: "加速と登坂に強い。電流はやや多め。", price: 1200, rarity: "common", motor: MOTOR_TORQUE },
  { id: "motor-speed", category: "motor", name: MOTOR_SPEED.name, description: "最高速重視。電池の減りが早い。", price: 1800, rarity: "rare", motor: MOTOR_SPEED },
  { id: "motor-hyper", category: "motor", name: MOTOR_HYPER.name, description: "圧倒的な回転数。コーナー対策と電池管理が必須。", price: 4200, rarity: "epic", motor: MOTOR_HYPER },
  // gears
  { id: "gear-4.0", category: "gear", name: "標準ギア 4.0:1", description: "バランス型。", price: 0, rarity: "common", gearRatio: 4.0, efficiency: 0.7 },
  { id: "gear-4.2", category: "gear", name: "パワーギア 4.2:1", description: "加速・登坂向け。最高速は下がる。", price: 500, rarity: "common", gearRatio: 4.2, efficiency: 0.7 },
  { id: "gear-3.5", category: "gear", name: "ハイスピードギア 3.5:1", description: "最高速向け。立ち上がりが鈍い。", price: 800, rarity: "common", gearRatio: 3.5, efficiency: 0.7 },
  { id: "gear-3.7-precision", category: "gear", name: "精密ギア 3.7:1", description: "加工精度が高く損失が少ない。", price: 2200, rarity: "rare", gearRatio: 3.7, efficiency: 0.78 },
  // tires
  { id: "tire-standard", category: "tire", name: "標準ゴムタイヤ 26mm", description: "標準。", price: 0, rarity: "common", radius: 0.013, rollingResistance: 0.03, massKg: 0.0 },
  { id: "tire-low", category: "tire", name: "ローハイトタイヤ 24mm", description: "重心が下がりコーナーに強い。最高速は落ちる。", price: 700, rarity: "common", radius: 0.012, rollingResistance: 0.03, massKg: -0.001 },
  { id: "tire-hard", category: "tire", name: "ハードタイヤ 26mm", description: "転がり抵抗が小さい。", price: 1100, rarity: "rare", radius: 0.013, rollingResistance: 0.022, massKg: 0.0 },
  { id: "tire-large", category: "tire", name: "大径タイヤ 28mm", description: "最高速が伸びるが重心が上がる。", price: 900, rarity: "common", radius: 0.014, rollingResistance: 0.032, massKg: 0.002 },
  // rollers
  { id: "roller-plastic", category: "roller", name: "プラローラー（標準幅）", description: "安価だが摩擦が大きい。", price: 0, rarity: "common", span: 0.090, friction: 0.09, massKg: -0.002 },
  { id: "roller-bearing", category: "roller", name: "ベアリングローラー", description: "摩擦が小さい。", price: 900, rarity: "common", span: 0.097, friction: 0.06, massKg: 0.0 },
  { id: "roller-wide", category: "roller", name: "ワイドアルミローラー", description: "幅が広くコーナーで安定。", price: 2000, rarity: "rare", span: 0.104, friction: 0.05, massKg: 0.003 },
  // batteries
  { id: "battery-nimh-2aa", category: "battery", name: BATTERY_NIMH_2AA.name, description: "標準の充電池。", price: 0, rarity: "common", battery: BATTERY_NIMH_2AA },
  { id: "battery-nimh-2500", category: "battery", name: BATTERY_HIGH_CAPACITY.name, description: "長持ち。少し重い。", price: 1600, rarity: "rare", battery: BATTERY_HIGH_CAPACITY },
  { id: "battery-nimh-power", category: "battery", name: BATTERY_POWER.name, description: "内部抵抗が小さく電圧が落ちにくい。容量は少なめ。", price: 2400, rarity: "rare", battery: BATTERY_POWER },
];

export const STARTER_PARTS: Record<PartCategory, string> = {
  motor: "motor-standard",
  gear: "gear-4.0",
  tire: "tire-standard",
  roller: "roller-plastic",
  battery: "battery-nimh-2aa",
};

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
