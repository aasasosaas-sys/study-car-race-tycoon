/** Shop / inventory actions on the profile (pure; return a new profile or an error message). */
import { BOX_LABEL, openBox, type BoxId, type BoxReward } from "../economy/boxes";
import { getPart } from "../parts/catalog";
import { CHARGERS, sparesFor } from "../pit/chargers";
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

/** Legacy facility id → the charger series. */
export function buyFacility(p: Profile, id: string): ShopResult {
  if (id === "auto-pit-charger") return buyCharger(p, "charger-auto");
  return { ok: false, error: "存在しない設備です" };
}

/** Buy a charger and start using it (spare packs that come with it start full). */
export function buyCharger(p: Profile, id: string): ShopResult {
  const c = CHARGERS.find((x) => x.id === id);
  if (!c) return { ok: false, error: "存在しない充電台です" };
  if (p.pit.owned.includes(c.id)) return { ok: false, error: "持っています" };
  if (p.wallet.coins < c.price) return { ok: false, error: "コインが足りません" };
  const bought = { ...p, wallet: { ...p.wallet, coins: p.wallet.coins - c.price }, pit: { ...p.pit, owned: [...p.pit.owned, c.id] } };
  return selectCharger(bought, c.id);
}

/** Switch to an owned charger. */
export function selectCharger(p: Profile, id: string): ShopResult {
  const c = CHARGERS.find((x) => x.id === id);
  if (!c || !p.pit.owned.includes(c.id)) return { ok: false, error: "持っていない充電台です" };
  const pit = { ...p.pit, spares: sparesFor(c, p.pit.spares) };
  // the relay station needs a second machine: pick one automatically if none is set
  if (c.twin && (!pit.relayMachineId || pit.relayMachineId === p.machineId || !p.machinesOwned.includes(pit.relayMachineId))) {
    pit.relayMachineId = p.machinesOwned.find((m) => m !== p.machineId) ?? null;
  }
  return { ok: true, profile: { ...p, facilities: { charger: c.id }, pit } };
}

/** Choose the machine that takes turns with the main one. */
export function setRelayMachine(p: Profile, machineId: string): ShopResult {
  if (!p.machinesOwned.includes(machineId)) return { ok: false, error: "持っていないマシンです" };
  if (machineId === p.machineId) return { ok: false, error: "走るマシンとは別のマシンを選んでください" };
  return { ok: true, profile: { ...p, pit: { ...p.pit, relayMachineId: machineId } } };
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
  // choosing the relay machine as the main one: the old main machine becomes the relay (batteries swap too)
  const pit = p.pit.relayMachineId === id ? { ...p.pit, relayMachineId: p.machineId, relayBattery: p.battery } : p.pit;
  const battery = p.pit.relayMachineId === id ? p.pit.relayBattery : p.battery;
  return { ok: true, profile: { ...p, machineId: id, battery, pit, parts: { ...p.parts, equipped } } };
}