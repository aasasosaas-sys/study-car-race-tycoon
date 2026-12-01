/**
 * Medal exchange: race medals (1 per day with 60 minutes of study) traded for boxes, coins,
 * research points, or a machine (any lineup machine for medals instead of coins).
 */
import { LINEUP } from "../machines/lineup";
import type { Profile } from "../player/profile";
import type { BoxId } from "../economy/boxes";

export interface MedalItem {
  id: string;
  name: string;
  description: string;
  medals: number;
  give: (p: Profile) => Profile;
}

const box = (id: BoxId) => (p: Profile): Profile => ({ ...p, inventory: { ...p.inventory, [id]: (p.inventory[id] ?? 0) + 1 } });

export const MEDAL_ITEMS: MedalItem[] = [
  { id: "medal-parts-box", name: "パーツ箱", description: "パーツかコイン・研究ポイントが入っている箱", medals: 1, give: box("parts-box") },
  { id: "medal-coins", name: "コイン 3,000枚", description: "コインと交換", medals: 1, give: (p) => ({ ...p, wallet: { ...p.wallet, coins: p.wallet.coins + 3000 } }) },
  { id: "medal-research", name: "研究ポイント +4", description: "研究所で使うポイント（勉強40分ぶん）", medals: 1, give: (p) => ({ ...p, wallet: { ...p.wallet, researchTenths: p.wallet.researchTenths + 40 } }) },
  { id: "medal-special-box", name: "特別パーツ箱", description: "レア以上のパーツだけが入っている箱", medals: 3, give: box("special-parts-box") },
];

/** A machine for medals: 1 medal per 3,000 coins of its price (rounded up; same medals as before the ×1.5 prices). */
export function machineMedalPrice(id: string): number | null {
  const m = LINEUP.find((x) => x.id === id);
  if (!m || m.price <= 0) return null;
  return Math.ceil(m.price / 3000);
}

export type MedalResult = { ok: true; profile: Profile; label: string } | { ok: false; error: string };

export function exchangeMedals(p: Profile, itemId: string): MedalResult {
  const item = MEDAL_ITEMS.find((x) => x.id === itemId);
  if (!item) return { ok: false, error: "その交換品はありません" };
  if (p.wallet.medals < item.medals) return { ok: false, error: "メダルが足りません" };
  const after = item.give({ ...p, wallet: { ...p.wallet, medals: p.wallet.medals - item.medals } });
  return { ok: true, profile: after, label: `${item.name} と交換しました` };
}

export function exchangeMachine(p: Profile, id: string): MedalResult {
  const price = machineMedalPrice(id);
  const m = LINEUP.find((x) => x.id === id);
  if (!m || price === null) return { ok: false, error: "交換できないマシンです" };
  if (p.machinesOwned.includes(id)) return { ok: false, error: "すでに持っています" };
  if (p.wallet.medals < price) return { ok: false, error: "メダルが足りません" };
  return { ok: true, label: `${m.name} と交換しました`, profile: { ...p, wallet: { ...p.wallet, medals: p.wallet.medals - price }, machinesOwned: [...p.machinesOwned, id] } };
}
