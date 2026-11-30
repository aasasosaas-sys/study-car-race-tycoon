/**
 * Parts modelled on the Tamiya Mini 4WD grade-up parts line-up (official list, English site, 2026-11-30:
 * https://www.tamiya.com/english/products/list.html?genre_item=e_303010). `item` is Tamiya's item number
 * for reference. Names are Japanese renderings of the official English names; the game values (rpm,
 * friction, mass, ...) are tuning estimates for this game, not Tamiya's specifications. Tools, screws,
 * oils, stickers, storage, chassis units and car-specific clear bodies are not machine parts and are left out.
 */
import { MOTOR_STANDARD } from "../machines/catalog";
import type { Chassis } from "../machines/lineup";
import type { MotorSpec } from "../machines/types";
import type { Part } from "./catalog";

type R = Part["rarity"];
const motor = (id: string, name: string, noLoadRpm: number, resistance: number, o: Partial<MotorSpec> = {}): MotorSpec => ({
  ...MOTOR_STANDARD,
  id,
  name,
  noLoadRpm,
  resistance,
  frictionTorque: 0.00075,
  heatCapacity: 9,
  cooling: 0.16,
  massKg: 0.018,
  ...o,
});
const M = (id: string, item: number, m: MotorSpec, shaft: Chassis, description: string, price: number, rarity: R): Part => ({ id, item, category: "motor", name: m.name, description, price, rarity, motor: m, shaft });
const G = (id: string, item: number, name: string, gearRatio: number, efficiency: number, shaft: Chassis, description: string, price: number, rarity: R): Part => ({ id, item, category: "gear", name, gearRatio, efficiency, shaft, description, price, rarity });
const T = (id: string, item: number, name: string, diameterMm: number, rollingResistance: number, massKg: number, bounce: number, description: string, price: number, rarity: R): Part => ({ id, item, category: "tire", name, diameterMm, rollingResistance, massKg, bounce, description, price, rarity });
const RO = (id: string, item: number, name: string, span: number, friction: number, massKg: number, description: string, price: number, rarity: R, needsPlate = false): Part => ({ id, item, category: "roller", name, span, friction, massKg, description, price, rarity, needsPlate });
const PL = (id: string, item: number, name: string, spanBonus: number, massKg: number, description: string, price: number, rarity: R): Part => ({ id, item, category: "plate", name, spanBonus, massKg, description, price, rarity });
const B = (id: string, item: number, name: string, brake: number, massKg: number, description: string, price: number, rarity: R): Part => ({ id, item, category: "brake", name, brake, massKg, description, price, rarity });
const D = (id: string, item: number, name: string, damper: number, massKg: number, cgDelta: number, description: string, price: number, rarity: R, needsPlate = false): Part => ({ id, item, category: "damper", name, damper, massKg, cgDelta, description, price, rarity, needsPlate });
const BE = (id: string, item: number, name: string, lossFactor: number, efficiencyBonus: number, massKg: number, description: string, price: number, rarity: R): Part => ({ id, item, category: "bearing", name, lossFactor, efficiencyBonus, massKg, description, price, rarity });
const E = (id: string, item: number, name: string, resistanceDelta: number, coolingBonus: number, massKg: number, description: string, price: number, rarity: R): Part => ({ id, item, category: "electric", name, resistanceDelta, coolingBonus, massKg, description, price, rarity });

// ---- motors
const TQ2 = motor("motor-torque2", "トルクチューン2モーター", 17200, 0.75, { frictionTorque: 0.0008 });
const RV2 = motor("motor-rev2", "レブチューン2モーター", 19400, 1.0, { frictionTorque: 0.0007 });
const AT2 = motor("motor-atomic2", "アトミックチューン2モーター", 17800, 0.92);
const HD3 = motor("motor-hyper3", "ハイパーダッシュ3モーター", 27000, 0.48, { frictionTorque: 0.00078, cooling: 0.15 });
const UD = motor("motor-ultra", "ウルトラダッシュモーター", 30500, 0.44, { frictionTorque: 0.00082, cooling: 0.12 });
const pro = (m: MotorSpec, id: string, name: string): MotorSpec => ({ ...m, id, name, massKg: m.massKg + 0.002 });

export const TAMIYA_PARTS: Part[] = [
  M("motor-torque2", 15484, TQ2, "single", "トルク重視の定番を改良。登坂と立ち上がりが強い。", 1500, "common"),
  M("motor-rev2", 15485, RV2, "single", "高回転型の改良版。平坦な高速コース向き。", 1600, "common"),
  M("motor-atomic2", 15486, AT2, "single", "回転とトルクのバランスを改良。扱いやすい。", 1100, "common"),
  M("motor-torque2-pro", 15487, pro(TQ2, "motor-torque2-pro", "トルクチューン2モーターPRO"), "double", "両軸用のトルクチューン2。", 1700, "common"),
  M("motor-rev2-pro", 15488, pro(RV2, "motor-rev2-pro", "レブチューン2モーターPRO"), "double", "両軸用のレブチューン2。", 1800, "common"),
  M("motor-atomic2-pro", 15489, pro(AT2, "motor-atomic2-pro", "アトミックチューン2モーターPRO"), "double", "両軸用のアトミックチューン2。", 1300, "common"),
  M("motor-hyper3", 15477, HD3, "single", "ハイパーダッシュの3代目。回転・トルクとも高い。", 4600, "epic"),
  M("motor-ultra", 15307, UD, "single", "非常に高回転。熱と電池の減りに要注意。", 5800, "epic"),

  // ---- gears
  G("gear-exc-3.7", 15434, "ハイスピードEXカウンターギア 3.7:1", 3.7, 0.74, "single", "カウンターギアの精度を上げた3.7:1。", 1100, "rare"),
  G("gear-pro-ex-3.7", 15429, "PRO ハイスピードEXギア 3.7:1（両軸）", 3.7, 0.75, "double", "両軸用。損失が少ない3.7:1。", 1300, "rare"),
  G("gear-pro-4.0-hs", 15355, "PRO ハイスピードギア 4:1（両軸）", 4.0, 0.72, "double", "両軸用の4:1。加速寄り。", 800, "common"),
  G("gear-super-xx-3.5", 15432, "超速ギアセット（片軸・XX系）", 3.5, 0.71, "single", "片軸用の超速ギア。", 900, "common"),
  G("gear-carbon-g13", 15462, "カーボン強化ギア（13T・8Tピニオン）", 4.0, 0.73, "single", "欠けにくく損失も少ない強化ギア。", 700, "common"),
  G("gear-reinforced-cover", 15438, "強化ギア＆ワンタッチギアカバー", 4.0, 0.72, "single", "外れにくいカバーと強化ギアのセット。", 800, "common"),
  G("gear-setting-fma", 15516, "セッティングギアセット（3.5:1・片軸）", 3.5, 0.74, "single", "細かく選べるギア比の高精度セット。", 2000, "rare"),
  G("gear-setting-ar", 15456, "セッティングギアセット（3.7:1・片軸）", 3.7, 0.75, "single", "高精度な3.7:1セット。", 2100, "rare"),
  G("gear-light-special", 15187, "軽量スペシャルギア（4:1・片軸）", 4.0, 0.76, "single", "軽くて回転が軽い4:1。", 1800, "rare"),
  G("gear-hs-counter", 15236, "ハイスピードカウンターギア 3.7:1", 3.7, 0.72, "single", "標準的な高速カウンターギア。", 700, "common"),
  G("gear-pro-super", 15349, "PRO 超速ギア 3.5:1（両軸）", 3.5, 0.72, "double", "両軸用の超速ギア（公式セット）。", 1000, "common"),

  // ---- tyres & wheels
  T("tire-ld-lf-arch31", 15546, "大径ローフリクションアーチタイヤ 31mm＆カーボンホイール", 31, 0.025, 0.003, -0.05, "直線最速クラス。転がりが軽い。", 2600, "epic"),
  T("tire-ld-lf-low31", 15544, "大径ローフリクションローハイト 31mm＆カーボンホイール", 31, 0.024, 0.003, -0.05, "背の低い31mm。転がりが非常に軽い。", 2700, "epic"),
  T("tire-ez-wide", 15552, "大径ワイドトレッドタイヤ＆ホイール 28mm", 28, 0.035, 0.003, 0.05, "幅広で安定。オフロードマシンに似合う。", 1000, "common"),
  T("tire-spike", 15547, "スパイクタイヤ＆ホイール 28mm", 28, 0.045, 0.003, 0.1, "ゴツいブロック。凹凸に強いが転がりは重い。", 900, "common"),
  T("tire-hard-low26-gray", 15545, "ハード小径ローハイト 26mm（グレー）＆カーボン", 26, 0.021, -0.001, -0.08, "硬く転がりが軽い。跳ねやすい。", 1500, "rare"),
  T("tire-shard-narrow24", 15543, "スーパーハード小径ナロー 24mm＆カーボン", 24, 0.019, -0.002, -0.12, "とても硬い小径。低重心で転がりも最軽量級。", 1800, "rare"),
  T("tire-shard-low26", 15542, "スーパーハード小径ローハイト 26mm＆カーボン", 26, 0.019, -0.001, -0.12, "とても硬い26mm。跳ねやすい。", 1800, "rare"),
  T("tire-lf-narrow24", 15541, "小径ローフリクションナロー 24mm＆カーボン", 24, 0.02, -0.002, -0.06, "低重心と低抵抗を両立。", 1900, "rare"),
  T("tire-lf-low26", 15534, "小径ローフリクションローハイト 26mm＆カーボン", 26, 0.02, -0.001, -0.06, "26mmの低抵抗タイヤ。", 1900, "rare"),
  T("tire-hg-lowrebound", 15507, "HGローリバウンドスポンジ（大径ナロー用）28mm", 28, 0.036, -0.001, 0.35, "着地の跳ねを強く抑える。転がりは重い。", 2000, "rare"),
  T("tire-narrow-reston", 15388, "ナローレストンスポンジ（ブラック）26mm", 26, 0.037, -0.002, 0.28, "軽いスポンジ。ジャンプの着地が安定。", 1100, "common"),
  T("tire-carbon-softslick", 15366, "大径カーボンホイール＆ソフトスリック 28mm", 28, 0.03, 0.001, 0.05, "やわらかいスリック。食いつきと軽さ。", 1500, "rare"),
  T("tire-white-arch-ld", 15414, "大径ナローホワイトアーチタイヤ 28mm", 28, 0.028, 0.001, 0, "白いアーチタイヤ。バランス型。", 800, "common"),
  T("tire-white-arch-sd", 15415, "小径カーボンホイール＆ホワイトアーチ 24mm", 24, 0.028, -0.001, 0, "小径のアーチタイヤ。", 800, "common"),
  T("tire-semi-pneu", 15239, "小径セミニューマチックタイヤ 24mm", 24, 0.034, -0.001, 0.15, "空気入り風の柔らかさ。", 700, "common"),
  T("tire-plated-reston", 15219, "小径メッキスポーク＆レストンスポンジ 24mm", 24, 0.036, -0.001, 0.25, "メッキホイールのスポンジタイヤ。", 900, "common"),
  T("tire-reston-blue", 15117, "レストンスポンジタイヤ（ブルー）26mm", 26, 0.037, -0.002, 0.3, "定番のスポンジタイヤ。", 900, "common"),

  // ---- rollers
  RO("roller-13-plastic-bb", 15551, "13mmプラローラー ボールベアリング（ブルー）", 0.097, 0.055, 0, "ベアリング入りの軽いプラローラー。", 1000, "common"),
  RO("roller-lf-double-19", 15532, "低摩擦プラ2段ローラー 19-19mm", 0.104, 0.05, 0.002, "上下19mmの2段。要プレート。", 1100, "common", true),
  RO("roller-lf-double-13", 15529, "低摩擦プラ2段ローラー 13-13mm", 0.099, 0.052, 0.001, "上下13mmの2段。", 900, "common"),
  RO("roller-lf-double-rubber", 15525, "低摩擦プラ2段ローラー ゴムリング付 13-12mm", 0.099, 0.04, 0.001, "ゴムリングで壁当たりがやわらかい。", 1100, "common"),
  RO("roller-hg-17-ringless", 15522, "HG 17mmアルミベアリングローラー（リングレス）", 0.102, 0.04, 0.002, "精度の高いアルミ17mm。", 2400, "rare"),
  RO("roller-rear-skid", 15520, "リヤスキッドローラーセット", 0.097, 0.06, 0.001, "後ろの下側にも当たるローラー。", 700, "common"),
  RO("roller-13-bb2", 15475, "13mmローラー用ボールベアリングII", 0.097, 0.05, 0, "ローラーの回転を軽くするベアリング。", 1200, "common"),
  RO("roller-hg-19-ringless", 15464, "HG 19mmアルミベアリングローラー（リングレス）", 0.104, 0.038, 0.003, "最高精度の19mm。要プレート。", 2600, "epic", true),
  RO("roller-lf-double-rb", 15457, "低摩擦プラ2段ローラー（赤・青）13-12mm", 0.099, 0.052, 0.001, "色違いの2段ローラー。", 900, "common"),
  RO("roller-17-alu-ring", 15449, "17mmアルミローラー プラリング付", 0.102, 0.042, 0.002, "プラリングで壁にやさしい17mm。", 2300, "rare"),
  RO("roller-13-alu-ringless", 15437, "13mmアルミベアリングローラー（リングレス）", 0.099, 0.045, 0.001, "13mmのアルミ。", 2100, "rare"),
  RO("roller-19-alu-dish", 15426, "19mmアルミローラー プラリング付（ディッシュ）", 0.104, 0.042, 0.003, "ディッシュ形の19mm。要プレート。", 2300, "rare", true),
  RO("roller-double-alu-rubber", 15418, "2段アルミローラー ゴムリング付 13-12mm", 0.1, 0.038, 0.002, "2段＋ゴムリングで安定。", 3200, "epic"),
  RO("roller-double-alu-98", 15403, "2段アルミローラー 9-8mm", 0.092, 0.05, 0.001, "小さな2段。幅を抑えたいときに。", 3000, "rare"),
  RO("roller-double-alu-1312", 15398, "2段アルミローラー 13-12mm", 0.1, 0.045, 0.002, "定番の2段アルミ。", 3000, "rare"),
  RO("roller-long-pole-13", 15408, "ロングスタビポール＆低摩擦13mmローラー", 0.099, 0.055, 0.001, "長いポールで乗り上げを防ぐ。", 900, "common"),
  RO("roller-lf-set", 15381, "低摩擦ローラーセット", 0.097, 0.05, 0, "摩擦の小さいプラローラー。", 800, "common"),
  RO("roller-19-alu-ring", 15251, "19mmアルミローラー プラリング付", 0.104, 0.045, 0.003, "19mmのアルミ。要プレート。", 2200, "rare", true),
  RO("roller-19-aero", 15160, "19mmアルミベアリングローラー（エアロスポーク）", 0.104, 0.04, 0.0025, "肉抜きスポークで軽い19mm。要プレート。", 2500, "rare", true),
  RO("roller-17-3spoke", 15161, "17mmアルミベアリングローラー（3本スポーク）", 0.102, 0.042, 0.0015, "軽い3本スポークの17mm。", 2300, "rare"),

  // ---- plates & stays
  PL("plate-hg-carbon-wide-rear-2", 15549, "HGカーボンワイドリヤプレート（2mm）", 0.005, 0.004, "厚くて硬いワイドリヤ。", 2600, "epic"),
  PL("plate-hg-carbon-wide-front-2", 15548, "HGカーボンワイドフロントプレート（2mm）", 0.005, 0.004, "厚くて硬いワイドフロント。", 2600, "epic"),
  PL("plate-frp-13-19", 15530, "FRP強化プレート（13・19mmローラー用）", 0.004, 0.003, "ローラーをしっかり支える。", 700, "common"),
  PL("plate-frp-wide-front-vz", 15524, "FRPワイドフロントプレート（片軸）", 0.005, 0.005, "フロントを広げる定番。", 800, "common"),
  PL("plate-hg-carbon-wide-rear-15", 15499, "HGカーボンワイドリヤプレート（1.5mm）", 0.005, 0.003, "軽くて硬いワイドリヤ。", 2400, "rare"),
  PL("plate-hg-carbon-wide-front-15", 15498, "HGカーボンワイドフロントプレート（1.5mm）", 0.005, 0.003, "軽くて硬いワイドフロント。", 2300, "rare"),
  PL("plate-hg-carbon-13-19", 15497, "HGカーボン強化プレート（13・19mmローラー用 1.5mm）", 0.004, 0.0022, "軽いカーボンの強化プレート。", 2800, "rare"),
  PL("plate-hg-carbon-set", 15495, "HGカーボン強化プレートセット（1.5mm）", 0.004, 0.002, "前後をカーボンで強化。", 2700, "rare"),
  PL("plate-frp-wide-front-cowl", 15472, "FRPワイドフロントプレート（フルカウル用）", 0.005, 0.005, "フルカウル向けのワイドフロント。", 700, "common"),
  PL("plate-frp-wide-rear-ar", 15452, "FRPワイドリヤプレート（AR用）", 0.005, 0.005, "リヤを広げるプレート。", 800, "common"),
  PL("plate-frp-wide-front-ar", 15451, "FRPワイドフロントプレート（AR用）", 0.005, 0.005, "フロントを広げるプレート。", 700, "common"),
  PL("plate-frp-short", 15431, "FRP強化プレートセット（ショート）", 0.003, 0.003, "短めで軽い強化プレート。", 700, "common"),
  PL("plate-frp-rear-multi", 15430, "FRPリヤマルチローラーセッティングステー", 0.004, 0.004, "リヤローラーの位置を細かく選べる。", 800, "common"),
  PL("plate-carbon-rear-double", 15412, "カーボン強化リヤ2段ローラーステー（3点固定）", 0.004, 0.003, "2段ローラー用の硬いステー。", 900, "rare"),
  PL("plate-frp-multi", 15394, "FRPマルチローラーセッティングステー", 0.004, 0.004, "ローラー位置を選べる万能ステー。", 700, "common"),
  PL("plate-roller-angle", 15373, "ローラー角度調整プレートセット", 0.003, 0.003, "ローラーを少し傾けて壁に押し付ける。", 900, "common"),
  PL("plate-frp-support", 15372, "FRPサポートプレートセット", 0.002, 0.003, "ステーの補強用。", 600, "common"),
  PL("plate-frp-side-extension", 15357, "PRO FRPサイドエクステンションローラーマウント", 0.006, 0.006, "ローラーを横に大きく張り出す。", 1200, "rare"),
  PL("plate-frp-rear-x", 15243, "FRPリヤローラーステー（片軸X系）", 0.004, 0.004, "リヤローラー用ステー。", 700, "common"),
  PL("plate-frp-x", 15242, "FRPプレート（片軸X系）", 0.003, 0.003, "汎用FRPプレート。", 600, "common"),
  PL("plate-frp-set", 15193, "FRP強化プレートセット", 0.003, 0.004, "前後の基本的な強化。", 600, "common"),
  PL("plate-frp-mount", 15150, "FRPマウントプレートセット", 0.002, 0.003, "いろいろな取り付けに使う。", 500, "common"),
  PL("plate-tube-stabi", 15528, "ハイマウントチューブスタビセット", 0.002, 0.002, "壁への乗り上げを防ぐスタビ。", 700, "common"),
  PL("plate-alu-motor-support", 15149, "アルミモーターサポート", 0.001, 0.003, "モーターを固定して振動を減らす。", 900, "common"),

  // ---- brakes
  B("brake-hg-carbon-15", 15550, "HGカーボンブレーキステー（1.5mm）", 0.65, 0, "軽くて効きの良いカーボンステー。", 2600, "epic"),
  B("brake-frp-rear-stay", 15518, "FRPリヤブレーキステーセット", 0.55, 0.001, "リヤ用ブレーキステー。", 1000, "common"),
  B("brake-sponge-mild", 15512, "ブレーキスポンジセット（マイルド・青）", 0.35, 0.001, "やさしく効く。登坂への影響が小さい。", 1000, "common"),
  B("brake-sponge-white", 15492, "ブレーキスポンジセット（白）", 0.45, 0.001, "中くらいの効き。", 1000, "common"),
  B("brake-sponge-3types", 15441, "ブレーキスポンジセット（3種）", 0.5, 0.001, "3種類を使い分けられる。", 1000, "common"),
  B("brake-set-ar", 15458, "ブレーキセット（AR用）", 0.5, 0.002, "専用のブレーキセット。", 900, "common"),
  B("brake-multi-ms", 15399, "マルチブレーキセット（両軸用）", 0.55, 0.002, "高さを選べるブレーキ。", 900, "common"),

  // ---- mass dampers
  D("damper-slim", 15501, "スリムマスダンパーセット", 0.3, 0.004, -0.0002, "薄くて軽い制振。", 1000, "common"),
  D("damper-side-ma", 15490, "サイドマスダンパーセット（両軸用）", 0.45, 0.006, -0.0004, "横に付けて低重心に。", 1600, "rare"),
  D("damper-ball-block", 15478, "ボールコネクター付マスダンパー（ブロック）", 0.6, 0.008, -0.0004, "ブロックウェイトが動いて衝撃を逃がす。要プレート。", 1300, "rare", true),
  D("damper-slide-front", 15469, "ワイドフロントスライドダンパー", 0.55, 0.006, 0, "ローラーが左右に動き壁の衝撃を吸収。要プレート。", 1200, "rare", true),
  D("damper-slide-rear", 15467, "ワイドリヤスライドダンパー", 0.6, 0.006, 0, "リヤ用のスライドダンパー。要プレート。", 1200, "rare", true),
  D("damper-side-ar", 15459, "サイドマスダンパーセット（片軸用）", 0.45, 0.006, -0.0004, "片軸用のサイドダンパー。", 1600, "rare"),
  D("damper-set", 15392, "マスダンパーセット", 0.4, 0.006, -0.0003, "標準的なマスダンパー。", 1000, "common"),
  D("damper-heavy-official", 15401, "マスダンパーセット（ヘビー）", 0.7, 0.012, -0.0005, "重くて強い制振。要プレート。", 1000, "common", true),
  D("damper-balance-weight", 15343, "マルチシャーシバランスウエイト", 0.15, 0.006, -0.0006, "重りで重心を下げる。", 700, "common"),

  // ---- bearings & shafts
  BE("bearing-lf-plastic", 15523, "低摩擦プラベアリングセット", 0.9, 0.005, 0, "安価に抵抗を少し減らす。", 600, "common"),
  BE("bearing-hg-round", 15519, "HG丸穴ボールベアリング（4個）", 0.5, 0.035, 0.001, "最高精度のボールベアリング。", 3600, "epic"),
  BE("shaft-hollow-60", 15440, "60mm中空ステンレスシャフト", 0.9, 0.01, -0.002, "軽いシャフト。", 600, "common"),
  BE("shaft-hollow-72", 15297, "72mm中空ステンレスシャフト", 0.9, 0.01, -0.002, "両軸用の軽いシャフト。", 600, "common"),
  BE("shaft-reinforced-60", 15416, "60mm強化シャフト（ブラック）", 0.95, 0.005, 0, "曲がりにくい強化シャフト。", 600, "common"),
  BE("shaft-reinforced-72", 15417, "72mm強化シャフト（ブラック）", 0.95, 0.005, 0, "両軸用の強化シャフト。", 600, "common"),
  BE("shaft-fluorine-ribbed", 15400, "フッ素コートギヤシャフト（リブ付）", 0.92, 0.008, 0, "ギアの回転が軽くなる。", 600, "common"),
  BE("shaft-fluorine-straight", 15390, "フッ素コートギヤシャフト（ストレート）", 0.92, 0.008, 0, "ギアの回転が軽くなる。", 500, "common"),
  BE("bearing-fluorine-steel", 15393, "フッ素コートスチールベアリング（4個）", 0.6, 0.025, 0.001, "低抵抗のスチールベアリング。", 1600, "rare"),
  BE("bearing-pro-gear", 15347, "PRO ギヤベアリングセット（両軸用）", 0.7, 0.03, 0.001, "両軸のギアを軽く回す。", 1800, "rare"),
  BE("bearing-11mm", 15345, "11mmボールベアリング（2個）", 0.7, 0.02, 0.001, "ホイール用のボールベアリング。", 1300, "common"),
  BE("bearing-9mm", 15344, "9mmボールベアリング（2個）", 0.72, 0.018, 0.001, "小さめのボールベアリング。", 1200, "common"),
  BE("bearing-hex", 15287, "六角穴ボールベアリング（4個）", 0.55, 0.03, 0.001, "しっかり固定できる六角穴。", 2400, "rare"),
  BE("shaft-hollow-prop", 15234, "中空プロペラシャフト", 0.85, 0.015, -0.001, "前後をつなぐ軽いシャフト。", 900, "common"),
  BE("bearing-mini-round", 15111, "ミニ丸穴ボールベアリング（4個）", 0.55, 0.03, 0.001, "定番の丸穴ボールベアリング。", 2200, "rare"),

  // ---- electric
  E("electric-standard", 0, "標準ターミナル", 0, 0, 0, "標準の電池ターミナル。", 0, "common"),
  E("electric-gold-super2", 15421, "金メッキターミナルセット（片軸用）", -0.02, 0, 0, "電気抵抗を減らして電圧の落ちを抑える。", 900, "common"),
  E("electric-gold-ms", 15360, "金メッキターミナルセット（両軸用）", -0.02, 0, 0, "両軸用の金メッキターミナル。", 900, "common"),
  E("electric-gold-x", 15237, "金メッキターミナルセット（X系）", -0.018, 0, 0, "金メッキで接触抵抗を減らす。", 800, "common"),
  E("electric-gold-b", 15046, "金メッキターミナルB", -0.015, 0, 0, "汎用の金メッキターミナル。", 700, "common"),
  E("electric-cooling-shield", 15340, "モーター冷却シールド", 0, 0.05, 0.001, "モーターの熱を逃がし、熱ダレを防ぐ。", 1200, "rare"),
];
