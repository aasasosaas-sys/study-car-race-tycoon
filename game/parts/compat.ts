/** Which parts fit which machine (pure). */
import { CHASSIS_LABEL, lineupEntry, type LineupEntry } from "../machines/lineup";
import { getPart, PARTS, STARTER_BY_CHASSIS, type Part, type PartCategory } from "./catalog";
import type { Equipped } from "./build";

export type Fit = { ok: true } | { ok: false; reason: string };

/** Can `part` be mounted on `machine` together with the other equipped parts? */
export function partFits(part: Part, machine: LineupEntry, equipped: Partial<Equipped>): Fit {
  if ((part.category === "motor" || part.category === "gear") && part.shaft !== machine.chassis) {
    const what = part.category === "motor" ? (part.shaft === "double" ? "両軸モーター" : "片軸モーター") : part.shaft === "double" ? "両軸用ギア" : "片軸用ギア";
    return { ok: false, reason: `${CHASSIS_LABEL[machine.chassis]}には${what}は付けられません` };
  }
  if (part.category === "tire" && part.diameterMm > machine.maxTireMm) {
    return { ok: false, reason: `${part.diameterMm}mm はボディに当たります（このマシンは ${machine.maxTireMm}mm まで）` };
  }
  if (part.needsPlate && (equipped.plate ?? "plate-none") === "plate-none") {
    return { ok: false, reason: "取り付けにプレートが必要です（プレートを先に付けてください）" };
  }
  return { ok: true };
}

export function partFitsMachineId(partId: string, machineId: string, equipped: Partial<Equipped>): Fit {
  const p = getPart(partId);
  if (!p) return { ok: false, reason: "存在しないパーツです" };
  return partFits(p, lineupEntry(machineId), equipped);
}

/**
 * Make an equipment set valid for a machine: anything that does not fit is replaced by the best
 * owned part that does (or the chassis starter part). Parts needing a plate drop off if the plate is removed.
 */
export function fitEquipment(equipped: Partial<Equipped>, machineId: string, owned: Record<string, number>): { equipped: Equipped; swapped: string[] } {
  const m = lineupEntry(machineId);
  const starters = STARTER_BY_CHASSIS[m.chassis];
  const out = { ...starters, ...equipped } as Equipped;
  const swapped: string[] = [];
  // plate first, so plate-dependent parts are checked against the final plate
  const order: PartCategory[] = ["plate", "body", "motor", "gear", "tire", "roller", "brake", "damper", "bearing", "battery", "electric"];
  for (const cat of order) {
    const cur = getPart(out[cat]);
    if (cur && partFits(cur, m, out).ok) continue;
    const candidates = PARTS.filter((p) => p.category === cat && (owned[p.id] ?? 0) > 0 && partFits(p, m, out).ok);
    // keep the same family if possible (e.g. hyper → hyper PRO), else the dearest owned part, else the starter
    const family = cur ? cur.id.replace(/-pro(-precision)?$/, "").replace(/-precision$/, "") : "";
    const pick = candidates.find((p) => p.id.startsWith(family) && family) ?? [...candidates].sort((a, b) => b.price - a.price)[0];
    out[cat] = pick?.id ?? starters[cat];
    if (cur) swapped.push(`${cur.name} → ${getPart(out[cat])?.name ?? out[cat]}`);
  }
  return { equipped: out, swapped };
}
