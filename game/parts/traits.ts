/**
 * What tyres, rollers and plates physically do (beyond size and weight), read from the kind of part.
 *
 * Tyres — the rubber compound decides three things at once:
 *  - grip μ: how much drive the tyres can put down (starts, steep climbs). In a corner a Mini 4WD has two
 *    fixed axles, so the tyres must slide sideways while the rollers steer it round: a grippy tyre scrubs
 *    and slows the machine in every corner, a low-friction tyre slides through.
 *  - stiffness: hard / low-friction rubber is stiff and springs back (bounces on landings), sponge is soft.
 *  - damping: sponge (and low-rebound sponge most of all) swallows the landing instead of throwing it back.
 * Rollers — the wall contact:
 *  - height of the contact: a second (upper) roller, a stabiliser pole or a skid roller catches the wall
 *    when the machine leans, so it does not ride up and over (more roll allowed before it climbs out).
 *  - rubber rings grip the wall: they slow the machine in corners (a brake) but stop it bouncing off the wall.
 *    Plastic rings on aluminium rollers soften the hit a little.
 * Plates and stays:
 *  - stiffness: the roller stays bend under the wall load in a corner, pulling the rollers in (narrower
 *    span when it matters most). Stock plastic bends most, FRP less, carbon (thicker = stiffer) hardly.
 *  - an angle plate tilts the rollers (down-thrust): the wall pushes the machine down onto the track in
 *    corners (harder to tip, costs some speed).
 *  - a motor support holds the motor still: cleaner gear mesh (a little less drivetrain loss).
 */
import type { Part } from "./catalog";

export interface TyreTraits {
  /** grip coefficient */
  mu: number;
  /** vertical stiffness as the bounce frequency of the machine on it [Hz] */
  hz: number;
  /** damping ratio of the tyre itself */
  zeta: number;
  label: string;
}

export function tyreTraits(p: Extract<Part, { category: "tire" }>): TyreTraits {
  const id = p.id;
  let t: TyreTraits;
  if (/lowrebound/.test(id)) t = { mu: 1.1, hz: 17, zeta: 0.55, label: "低反発スポンジ" };
  else if (/sponge|reston/.test(id)) t = { mu: 1.15, hz: 18, zeta: 0.4, label: "スポンジ" };
  else if (/semi-pneu/.test(id)) t = { mu: 1.0, hz: 19, zeta: 0.3, label: "セミニューマチック" };
  else if (/shard/.test(id)) t = { mu: 0.62, hz: 34, zeta: 0.08, label: "スーパーハード" };
  else if (/lf/.test(id)) t = { mu: 0.55, hz: 28, zeta: 0.12, label: "ローフリクション" };
  else if (/hard/.test(id)) t = { mu: 0.75, hz: 30, zeta: 0.1, label: "ハード" };
  else if (/spike/.test(id)) t = { mu: 1.05, hz: 20, zeta: 0.2, label: "スパイク" };
  else if (/softslick/.test(id)) t = { mu: 1.05, hz: 20, zeta: 0.22, label: "ソフトスリック" };
  else if (/wide/.test(id)) t = { mu: 1.0, hz: 22, zeta: 0.18, label: "ワイド" };
  else t = { mu: 0.9, hz: 22, zeta: 0.18, label: "ゴム" };
  // a rounded (arch) profile touches with a narrow strip: less grip
  if (/arch/.test(id)) t = { ...t, mu: t.mu * 0.85, label: `${t.label}・アーチ` };
  return t;
}

export interface RollerTraits {
  /** wall contact height above the road [m] */
  height: number;
  /** extra roll allowed before the machine rides over the wall [rad] */
  catchRoll: number;
  /** extra roll damping (rubber / plastic rings) */
  rollDamping: number;
  label: string;
}

export function rollerTraits(p: Extract<Part, { category: "roller" }>): RollerTraits {
  const id = p.id;
  const n = p.name;
  const rubber = /rubber|ゴム/.test(id + n);
  const ring = !rubber && /ring|リング/.test(id + n) && !/ringless|リングレス/.test(id + n);
  const twoStage = /2stage|double|2段/.test(id + n);
  const pole = /pole|ポール/.test(id + n);
  const skid = /skid|スキッド/.test(id + n);
  const parts: string[] = [];
  if (twoStage) parts.push("2段");
  if (pole) parts.push("スタビポール");
  if (skid) parts.push("スキッド");
  if (rubber) parts.push("ゴムリング");
  else if (ring) parts.push("プラリング");
  return {
    height: twoStage ? 0.011 : 0.008,
    catchRoll: (twoStage ? 0.06 : 0) + (pole ? 0.1 : 0) + (skid ? 0.04 : 0),
    rollDamping: rubber ? 0.25 : ring ? 0.1 : 0,
    label: parts.join("・"),
  };
}

export interface PlateTraits {
  /** how far the roller stays bend in at 3 g of wall load [m] */
  flex: number;
  /** roller down-thrust angle [rad] */
  thrust: number;
  /** extra roll allowed before riding over (high-mount stabilisers) [rad] */
  catchRoll: number;
  /** drivetrain efficiency gain (motor held still) */
  efficiency: number;
  label: string;
}

/** stock plastic bumper stays (no plate) */
export const STOCK_STAY_FLEX = 0.003;

export function plateTraits(p: Extract<Part, { category: "plate" }> | undefined): PlateTraits {
  if (!p || p.id === "plate-none") return { flex: STOCK_STAY_FLEX, thrust: 0, catchRoll: 0, efficiency: 0, label: "樹脂バンパー（しなる）" };
  const id = p.id;
  const carbon = /carbon/.test(id);
  const thick = /-2$|2mm/.test(id + p.name);
  const flex = carbon ? (thick ? 0.0003 : 0.0006) : /alu/.test(id) ? 0.0008 : 0.0015;
  const t: PlateTraits = { flex, thrust: 0, catchRoll: 0, efficiency: 0, label: carbon ? (thick ? "カーボン2mm（ほぼしならない）" : "カーボン（しなりにくい）") : "FRP（少ししなる）" };
  if (/angle/.test(id)) {
    t.thrust = (2.5 * Math.PI) / 180;
    t.label += "・スラスト角2.5°";
  }
  if (/stabi/.test(id)) {
    t.catchRoll = 0.12;
    t.label += "・ハイマウントスタビ";
  }
  if (/motor-support/.test(id)) {
    t.efficiency = 0.015;
    t.flex = STOCK_STAY_FLEX;
    t.label = "モーター固定（ギアのかみ合いが安定）";
  }
  return t;
}

/** One line for the shop: what this part does physically. */
export function partTraitText(p: Part): string | null {
  switch (p.category) {
    case "tire": {
      const t = tyreTraits(p);
      const grip = t.mu >= 1.05 ? "グリップ強（コーナーでこすれて減速）" : t.mu <= 0.65 ? "グリップ弱（コーナーで滑って減速しにくい・発進で空転しやすい）" : t.mu <= 0.8 ? "グリップやや弱" : "グリップ標準";
      const bounce = t.zeta >= 0.35 ? "着地の衝撃を吸う" : t.hz >= 28 ? "硬く、着地で跳ねやすい" : "反発は標準";
      return `${t.label}：${grip}・${bounce}`;
    }
    case "roller": {
      const r = rollerTraits(p);
      const bits: string[] = [];
      if (r.catchRoll > 0) bits.push("壁に乗り上げにくい");
      if (r.rollDamping >= 0.2) bits.push("壁をつかんで減速するが、壁で跳ねない");
      else if (r.rollDamping > 0) bits.push("壁当たりがやわらかい");
      return r.label ? `${r.label}：${bits.join("・") || "標準"}` : null;
    }
    case "plate":
      return plateTraits(p).label;
    default:
      return null;
  }
}

/** A few words for small cards (tyre compound, roller type, plate material). */
export function partTraitLabel(p: Part): string | null {
  if (p.category === "tire") return tyreTraits(p).label;
  if (p.category === "roller") return rollerTraits(p).label || null;
  if (p.category === "plate") return plateTraits(p).label.split("（")[0];
  return null;
}
