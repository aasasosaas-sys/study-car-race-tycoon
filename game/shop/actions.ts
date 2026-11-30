/** Shop / inventory actions on the profile (pure; return a new profile or an error message). */
import { BOX_LABEL, openBox, type BoxId, type BoxReward } from "../economy/boxes";
import { FACILITIES, getPart } from "../parts/catalog";
import { fitEquipment, partFitsMachineId } from "../parts/compat";
import type { Profile } from "../player/profile";
import { LINEUP } from "../machines/lineup";

export type ShopResult = { ok: true; profile: Profile } | { ok: false; error: string };

export function buyPart(p: Profile, partId: string): ShopResult {
  const part = getPart(partId);
  if (!part) return { ok: false, error: "存在しないパーツです" };
  if ((p.parts.owned[partId] ?? 0) > 0) return { ok: false, error: "すでに持っています" };
  if (p.wallet.coins < part.price) return { ok: false, error: "コインが足りません" };
  return {
    ok: true,
    profile: { ...p, wallet: { ...p.wallet, coins: p.wallet.coins - part.price }, parts: { ...p.parts, owned: { ...p.parts.owned, [partId]: 1 } } },
  };
}

export function equipPart(p: Profile, partId: string): ShopResult {
  const part = getPart(partId);
  if (!part) return { ok: false, error: "存在しないパーツです" };
  if ((p.parts.owned[partId] ?? 0) <= 0) return { ok: false, error: "持っていないパーツです" };
  const fit = partFitsMachineId(partId, p.machineId, p.parts.equipped);
  if (!fit.ok) return { ok: false, error: fit.reason };
  // e.g. removing the plate also takes off parts that need it
  const { equipped } = fitEquipment({ ...p.parts.equipped, [part.category]: partId }, p.machineId, p.parts.owned);
  return { ok: true, profile: { ...p, parts: { ...p.parts, equipped } } };
}

export function buyFacility(p: Profile, id: string): ShopResult {
  const f = FACILITIES.find((x) => x.id === id);
  if (!f) return { ok: false, error: "存在しない設備です" };
  if (id === "auto-pit-charger" && p.facilities.autoPitCharger) return { ok: false, error: "設置済みです" };
  if (p.wallet.coins < f.price) return { ok: false, error: "コインが足りません" };
  return { ok: true, profile: { ...p, wallet: { ...p.wallet, coins: p.wallet.coins - f.price }, facilities: { ...p.facilities, autoPitCharger: true } } };
}

export type OpenResult = { ok: true; profile: Profile; reward: BoxReward; label: string } | { ok: false; error: string };

export function openInventoryBox(p: Profile, box: BoxId): OpenResult {
  if ((p.inventory[box] ?? 0) <= 0) return { ok: false, error: `${BOX_LABEL[box]}を持っていません` };
  const reward = openBox(box, p.rngCounter, p.parts.owned);
  const wallet = { ...p.wallet };
  const owned = { ...p.parts.owned };
  let label: string;
  switch (reward.kind) {
    case "coins":
      wallet.coins += reward.amount;
      label = `コイン +${reward.amount}`;
      break;
    case "research":
      wallet.researchTenths += reward.tenths;
      label = `研究ポイント +${(reward.tenths / 10).toFixed(1)}`;
      break;
    case "part":
      owned[reward.partId] = 1;
      label = `パーツ「${getPart(reward.partId)?.name}」`;
      break;
    case "duplicate":
      wallet.coins += reward.coins;
      label = `「${getPart(reward.partId)?.name}」（所持済み → コイン +${reward.coins}）`;
      break;
  }
  return {
    ok: true,
    reward,
    label,
    profile: { ...p, wallet, parts: { ...p.parts, owned }, inventory: { ...p.inventory, [box]: (p.inventory[box] ?? 0) - 1 }, rngCounter: (p.rngCounter + 1) >>> 0 },
  };
}

export function buyMachine(p: Profile, id: string): ShopResult {
  const m = LINEUP.find((x) => x.id === id);
  if (!m) return { ok: false, error: "存在しないマシンです" };
  if (p.machinesOwned.includes(id)) return { ok: false, error: "すでに持っています" };
  if (p.wallet.coins < m.price) return { ok: false, error: "コインが足りません" };
  return { ok: true, profile: { ...p, wallet: { ...p.wallet, coins: p.wallet.coins - m.price }, machinesOwned: [...p.machinesOwned, id] } };
}

export function selectMachine(p: Profile, id: string): ShopResult {
  if (!p.machinesOwned.includes(id)) return { ok: false, error: "持っていないマシンです" };
  // parts that do not fit the new chassis / body are swapped for ones that do
  const { equipped } = fitEquipment(p.parts.equipped, id, p.parts.owned);
  return { ok: true, profile: { ...p, machineId: id, parts: { ...p.parts, equipped } } };
}