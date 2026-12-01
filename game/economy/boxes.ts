/**
 * Reward boxes. Contents are drawn from a seeded RNG stored in the profile, so a server can
 * reproduce exactly what a box gave (no client-side reroll by reloading).
 */
import { PARTS, type Part } from "../parts/catalog";
import { PRICE_SCALE } from "../config/economy";

export type BoxId = "material-box" | "parts-box" | "special-parts-box";

export const BOX_LABEL: Record<BoxId, string> = {
  "material-box": "素材箱",
  "parts-box": "パーツ箱",
  "special-parts-box": "特別パーツ箱",
};

export type BoxReward = { kind: "coins"; amount: number } | { kind: "research"; tenths: number } | { kind: "part"; partId: string } | { kind: "duplicate"; partId: string; coins: number };

/** mulberry32: small deterministic PRNG */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickPart(r: () => number, pool: Part[]): Part {
  const weights = pool.map((p) => (p.rarity === "epic" ? 1 : p.rarity === "rare" ? 3 : 6));
  let x = r() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) {
    x -= weights[i];
    if (x <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

/** Open one box. `seed` must come from (and then advance) the profile's RNG counter. */
export function openBox(box: BoxId, seed: number, owned: Record<string, number>): BoxReward {
  const r = rng(seed);
  const buyable = PARTS.filter((p) => p.price > 0);
  if (box === "material-box") {
    return r() < 0.6 ? { kind: "coins", amount: Math.round((100 + Math.floor(r() * 201)) * PRICE_SCALE) } : { kind: "research", tenths: 10 + Math.floor(r() * 21) };
  }
  const pool = box === "special-parts-box" ? buyable.filter((p) => p.rarity !== "common") : buyable;
  if (box === "parts-box" && r() < 0.35) return { kind: "coins", amount: Math.round((200 + Math.floor(r() * 301)) * PRICE_SCALE) };
  const part = pickPart(r, pool);
  if ((owned[part.id] ?? 0) > 0) return { kind: "duplicate", partId: part.id, coins: Math.round(part.price * 0.5) };
  return { kind: "part", partId: part.id };
}
