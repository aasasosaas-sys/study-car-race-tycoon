import { describe, expect, it } from "vitest";
import { soundProfile, voiceFrequencies } from "../../audio/profiles";
import { PARTS } from "../../game/parts/catalog";
import { STARTER_PARTS } from "../../game/parts/catalog";

describe("part sound profiles", () => {
  it("every sound-making part has its own voice (no silent fallback)", () => {
    const fallback = soundProfile({});
    for (const p of PARTS.filter((x) => x.category !== "battery")) {
      const prof = soundProfile({ ...STARTER_PARTS, [p.category]: p.id });
      const voice = prof[p.category as "motor" | "gear" | "tire" | "roller"];
      if (STARTER_PARTS[p.category] === p.id) expect(voice).toEqual(fallback[p.category as "motor"]);
      else expect(voice, p.id).not.toEqual(fallback[p.category as "motor"]);
    }
  });

  it("pitch follows the machine: faster or lower geared → higher motor whine", () => {
    const p = soundProfile(STARTER_PARTS);
    const slow = voiceFrequencies(p, 2, 4, 0.013);
    const fast = voiceFrequencies(p, 4, 4, 0.013);
    expect(fast.commutator).toBeCloseTo(slow.commutator * 2, 6);
    expect(voiceFrequencies(p, 4, 4.2, 0.013).commutator).toBeGreaterThan(fast.commutator);
    // 3.5 m/s, 4:1, 26 mm tyre ≈ 10,300 rpm → ~514 Hz commutator buzz
    expect(voiceFrequencies(p, 3.5, 4, 0.013).commutator).toBeGreaterThan(400);
    expect(voiceFrequencies(p, 3.5, 4, 0.013).commutator).toBeLessThan(650);
  });

  it("the two gear meshes differ (audible beating) for every gear", () => {
    for (const id of ["gear-4.0", "gear-4.2", "gear-3.5", "gear-3.7-precision"]) {
      const ratio = Number(id.match(/\d\.\d/)![0]);
      const f = voiceFrequencies(soundProfile({ gear: id }), 4, ratio, 0.013);
      expect(Math.abs(f.pinionMesh - f.spurMesh), id).toBeGreaterThan(50);
    }
  });
});
