import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { LINEUP, machineSpecFor } from "@/game/machines/lineup";
import { buildMachine, benchMachine } from "@/game/parts/build";
import { STARTER_PARTS } from "@/game/parts/catalog";
import { TRAINING_CIRCUIT } from "@/game/circuits/catalog";
import { migrateProfile, newProfile } from "@/game/player/profile";
import { buyMachine, selectMachine } from "@/game/shop/actions";

const pub = (p: string) => path.join(import.meta.dirname, "..", "..", "public", p);

describe("machine lineup", () => {
  it("has 12 machines with unique ids, all models exported", () => {
    expect(LINEUP).toHaveLength(12);
    expect(new Set(LINEUP.map((m) => m.id)).size).toBe(12);
    for (const m of LINEUP) {
      for (const lod of [0, 1, 2]) expect(existsSync(pub(`models/machines/${m.id}/machine-lod${lod}.glb`))).toBe(true);
      expect(existsSync(pub(`models/machines/${m.id}/thumbnail.webp`))).toBe(true);
      const meta = JSON.parse(readFileSync(pub(`models/machines/${m.id}/metadata.json`), "utf8"));
      expect(meta.id).toBe(m.id);
      expect(meta.validation).toBe("OK");
    }
  });

  it("body characteristics make machines feel different", () => {
    // with a faster motor the body's mass and drag matter (top speed spread ≥ ~0.5 km/h)
    const res = LINEUP.map((m) => benchMachine(buildMachine(machineSpecFor(m.id), { ...STARTER_PARTS, motor: "motor-speed" }), TRAINING_CIRCUIT));
    const tops = res.map((r) => r.topSpeed);
    expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(0.14);
    const lightest = machineSpecFor("machine-006");
    expect(lightest.baseMassKg).toBeLessThan(machineSpecFor("machine-001").baseMassKg);
  });
});

describe("buy / select machines", () => {
  it("buys with coins and switches", () => {
    let p = { ...newProfile(), wallet: { coins: 5000, researchTenths: 0, medals: 0 } };
    expect(selectMachine(p, "machine-002").ok).toBe(false);
    const r = buyMachine(p, "machine-002");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    p = r.profile;
    expect(p.wallet.coins).toBe(1000);
    expect(buyMachine(p, "machine-002").ok).toBe(false);
    expect(buyMachine(p, "machine-012")).toEqual({ ok: false, error: "コインが足りません" });
    const s = selectMachine(p, "machine-002");
    expect(s.ok && s.profile.machineId).toBe("machine-002");
  });

  it("old saves own machine-001", () => {
    expect(migrateProfile({} as never).machinesOwned).toContain("machine-001");
  });
});
