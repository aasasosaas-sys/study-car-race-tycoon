/**
 * Pit chargers (upgradeable facility). Pure data + helpers, shared by the simulation, the shop and the
 * session confirmation.
 *
 *  - amps:   charge current per slot [A] (faster charging wears NiMH packs a little: see stepBattery)
 *  - slots:  batteries it can charge at once (installed pack + spare packs, or both relay machines)
 *  - spares: spare packs that come with it; they charge whenever they sit on the charger, and at a
 *            pit stop a charged spare is swapped in (a few seconds) instead of waiting for a charge
 *  - auto:   works during study time (a flat battery is charged / swapped in the pit and the machine runs on);
 *            without it the machine waits for the next break
 *  - twin:   two machines take turns: when the running one goes flat, the charged one goes out
 */
import { scalePrice } from "../config/economy";
import type { BatteryState } from "../machines/types";

export type ChargerId = "charger-basic" | "charger-auto" | "charger-rapid" | "charger-dual" | "charger-dual-rapid" | "station-twin";

export interface ChargerSpec {
  id: ChargerId;
  name: string;
  description: string;
  price: number;
  amps: number;
  slots: number;
  spares: number;
  auto: boolean;
  twin: boolean;
}

const BASE_CHARGERS: ChargerSpec[] = [
  { id: "charger-basic", name: "基本充電器", description: "休憩中だけ 1.0A でゆっくり充電する。勉強中に電池が切れたら、次の休憩まで止まる。", price: 0, amps: 1.0, slots: 1, spares: 0, auto: false, twin: false },
  { id: "charger-auto", name: "自動ピット充電器", description: "勉強中に電池が切れても、ピットで 3.8A で充電して走りに戻る（80%まで）。", price: 2500, amps: 3.8, slots: 1, spares: 0, auto: true, twin: false },
  { id: "charger-rapid", name: "急速充電器", description: "6.5A の急速充電でピットの時間が短い。そのかわり充電のたびに電池が少し劣化する。", price: 6000, amps: 6.5, slots: 1, spares: 0, auto: true, twin: false },
  { id: "charger-dual", name: "2本同時充電器", description: "充電は 1.6A と遅いが、予備の電池を1本付属。走っている間に予備を充電しておき、ピットでは約10秒で積み替える。", price: 5000, amps: 1.6, slots: 2, spares: 1, auto: true, twin: false },
  { id: "charger-dual-rapid", name: "2本同時・急速充電器", description: "予備の電池1本を 3.8A で充電。積み替えも充電も速い上位モデル。", price: 11000, amps: 3.8, slots: 2, spares: 1, auto: true, twin: false },
  { id: "station-twin", name: "2台交代ステーション", description: "2台のマシンを 3.8A で同時に充電。走っているマシンの電池が切れたら、充電済みのもう1台が約20秒で交代して走る。マシンを2台持っている必要がある。", price: 15000, amps: 3.8, slots: 2, spares: 0, auto: true, twin: true },
];

/** Prices are the catalogue values above × PRICE_SCALE. */
export const CHARGERS: ChargerSpec[] = BASE_CHARGERS.map((c) => ({ ...c, price: scalePrice(c.price) }));

export const DEFAULT_CHARGER: ChargerId = "charger-basic";
/** Time to take the flat pack out and put a charged spare in [s] */
export const PACK_SWAP_S = 10;
/** Time for the relay machine to take over [s] */
export const CAR_SWAP_S = 20;

export function getCharger(id: ChargerId | string | undefined): ChargerSpec {
  return CHARGERS.find((c) => c.id === id) ?? CHARGERS[0];
}

/** Facilities as stored in the profile and passed to the simulation (older saves only have autoPitCharger). */
export interface Facilities {
  /** legacy (v≤6): the automatic pit charger */
  autoPitCharger?: boolean;
  /** charger in use */
  charger?: ChargerId;
}

export function activeCharger(f: Facilities | undefined): ChargerSpec {
  if (f?.charger) return getCharger(f.charger);
  return getCharger(f?.autoPitCharger ? "charger-auto" : DEFAULT_CHARGER);
}

/** Pit equipment state kept in the profile. */
export interface PitState {
  owned: ChargerId[];
  /** charge of the spare packs (length = the charger's spares) */
  spares: BatteryState[];
  /** machine that takes turns with the main one (2台交代ステーション) */
  relayMachineId: string | null;
  relayBattery: BatteryState;
}

export function newPitState(): PitState {
  return { owned: [DEFAULT_CHARGER], spares: [], relayMachineId: null, relayBattery: { soc: 1, wear: 0 } };
}

/** Spare list sized for a charger (new packs come full). */
export function sparesFor(c: ChargerSpec, spares: BatteryState[]): BatteryState[] {
  return Array.from({ length: c.spares }, (_, i) => spares[i] ?? { soc: 1, wear: 0 });
}
