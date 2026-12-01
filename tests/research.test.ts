import { describe, expect, it } from "vitest";
import { newProfile } from "@/game/player/profile";
import { applyResearch, doResearch, LEVEL_RESEARCH, RESEARCH, researchLevel, teamBonus } from "@/game/research/tree";
import { exchangeMachine, exchangeMedals, machineMedalPrice } from "@/game/shop/medals";
import { buildMachine } from "@/game/parts/build";
import { MACHINE_001 } from "@/game/machines/catalog";
import { STARTER_PARTS } from "@/game/parts/catalog";

describe("research", () => {
  it("costs points, needs the previous step, and is applied to the machine", () => {
    let p = { ...newProfile(), wallet: { coins: 0, researchTenths: 100, medals: 0 } };
    expect(doResearch(p, "r-motor-2").ok).toBe(false); // needs r-motor-1
    const r = doResearch(p, "r-motor-1");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    p = r.profile;
    expect(p.wallet.researchTenths).toBe(70);
    expect(doResearch(p, "r-motor-1").ok).toBe(false); // already done
    const base = buildMachine(MACHINE_001, STARTER_PARTS);
    const tuned = buildMachine(MACHINE_001, STARTER_PARTS, p.research);
    expect(tuned.motor.resistance).toBeCloseTo(base.motor.resistance * 0.97);
  });

  it("does not depend on the order researched and keeps efficiency in bounds", () => {
    const all = RESEARCH.map((r) => r.id);
    const m = buildMachine(MACHINE_001, STARTER_PARTS);
    expect(applyResearch(m, all)).toEqual(applyResearch(m, [...all].reverse()));
    expect(applyResearch(m, all).drivetrainEfficiency).toBeLessThanOrEqual(0.94);
  });

  it("refuses when points are short", () => {
    const p = { ...newProfile(), wallet: { coins: 0, researchTenths: 20, medals: 0 } };
    expect(doResearch(p, "r-motor-1").ok).toBe(false);
  });
});

describe("medal exchange", () => {
  it("trades medals for items and machines", () => {
    const p = { ...newProfile(), wallet: { coins: 0, researchTenths: 0, medals: 3 } };
    const a = exchangeMedals(p, "medal-coins");
    expect(a.ok && a.profile.wallet.coins === 3000 && a.profile.wallet.medals === 2).toBe(true);
    expect(exchangeMedals(p, "medal-special-box").ok).toBe(true);
    expect(machineMedalPrice("machine-002")).toBe(2);
    const m = exchangeMachine(p, "machine-002");
    expect(m.ok && m.profile.machinesOwned.includes("machine-002")).toBe(true);
    expect(exchangeMachine(p, "machine-032").ok).toBe(false); // 9 medals
  });
});

describe("more research", () => {
  it("repeatable research levels up, costs more each level and stops at the max", () => {
    let p = { ...newProfile(), wallet: { coins: 0, researchTenths: 100_000, medals: 0 } };
    const base = buildMachine(MACHINE_001, STARTER_PARTS);
    for (let i = 0; i < 3; i++) {
      const r = doResearch(p, "r-lv-motor");
      expect(r.ok).toBe(true);
      if (r.ok) p = r.profile;
    }
    expect(researchLevel(p.research, "r-lv-motor")).toBe(3);
    expect(p.wallet.researchTenths).toBe(100_000 - (200 + 300 + 400));
    expect(buildMachine(MACHINE_001, STARTER_PARTS, p.research).motor.noLoadRpm).toBeCloseTo(base.motor.noLoadRpm * 1.012);
    const lr = LEVEL_RESEARCH.find((x) => x.id === "r-lv-weight")!;
    for (let i = 0; i < lr.maxLevel; i++) {
      const r = doResearch(p, lr.id);
      if (r.ok) p = r.profile;
    }
    expect(doResearch(p, lr.id).ok).toBe(false);
  });

  it("team research raises the lap prize, research points and pit charging", () => {
    expect(teamBonus([])).toEqual({ lapPrize: 1, researchGain: 1, pitCharge: 1 });
    const b = teamBonus(["r-team-1", "r-team-2", "r-team-3", "r-lv-prize", "r-lv-prize"]);
    expect(b.lapPrize).toBeCloseTo(1.05 * 1.04);
    expect(b.pitCharge).toBeCloseTo(1.1);
    expect(b.researchGain).toBeCloseTo(1.1);
  });
});
