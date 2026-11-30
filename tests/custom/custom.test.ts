import { beforeEach, describe, expect, it } from "vitest";
import { buyMod, createCustomMachine, deleteCustomCourse, previewCourse, saveCustomCourse, setLook } from "../../game/custom/actions";
import { setCustomContent } from "../../game/custom/registry";
import { newProfile, type Profile } from "../../game/player/profile";
import { getCourse, machineFor } from "../../game/catalog";
import { lineupEntry, machineModelId, machineSpecFor } from "../../game/machines/lineup";
import { selectCourse } from "../../game/circuits/unlock";
import { courseGeometry } from "../../game/circuits/geometry";
import type { Segment } from "../../game/circuits/course";

const rich = (p: Profile): Profile => ({ ...p, wallet: { ...p.wallet, coins: 100_000 } });
const ok = <T extends { ok: boolean }>(r: T) => {
  if (!r.ok) throw new Error((r as unknown as { error: string }).error);
  return r as T & { ok: true };
};

const easy: Segment[] = [{ kind: "straight", length: 2 }, { kind: "corner", radius: 0.7, angleDeg: 180 }, { kind: "straight", length: 2 }];
const brutal: Segment[] = [{ kind: "straight", length: 3 }, { kind: "slope", length: 1.5, gradeDeg: 60 }, { kind: "straight", length: 0.3 }, { kind: "slope", length: 1.5, gradeDeg: -60 }, { kind: "corner", radius: 0.2, angleDeg: 180 }];

beforeEach(() => setCustomContent({}));

describe("custom courses", () => {
  it("free layouts are closed automatically and judged; easy courses pay little", () => {
    const { course, judge } = previewCourse("custom-t", "t", easy, true, 0);
    expect(courseGeometry(course).closureError).toBeLessThan(1e-6);
    expect(judge.verified).toBe(true);
    expect(judge.multiplier).toBeLessThan(1.3);
    expect(judge.runs).toHaveLength(4);
  });

  it("a course nobody can finish can still be saved (unverified, prize capped)", () => {
    const r = ok(saveCustomCourse(newProfile(), { name: "鬼", layout: brutal, autoClose: true, now: 1 }));
    const cc = r.profile.customCourses[0];
    expect(cc.judge?.verified).toBe(false);
    expect(cc.judge!.multiplier).toBeLessThanOrEqual(2.0);
    expect(cc.course.prizeMultiplier).toBe(cc.judge!.multiplier);
  });

  it("saved courses can be selected, raced and deleted", () => {
    let p = ok(saveCustomCourse(newProfile(), { name: "マイコース", layout: easy, autoClose: true, now: 2 })).profile;
    const id = p.customCourses[0].course.id;
    p = ok(selectCourse(p, id)).profile;
    expect(getCourse(p.courseId).name).toBe("マイコース");
    p = ok(deleteCustomCourse(p, id)).profile;
    expect(p.courseId).toBe("training-circuit");
  });
});

describe("custom machines and body mods", () => {
  it("mods trade one thing for another and cost coins per level", () => {
    let p = rich(newProfile());
    const before = machineSpecFor("machine-001");
    p = ok(buyMod(p, "machine-001", "lighten", 2)).profile;
    p = ok(buyMod(p, "machine-001", "lowdown", 3)).profile;
    setCustomContent(p);
    const after = machineSpecFor("machine-001");
    expect(after.baseMassKg).toBeLessThan(before.baseMassKg);
    expect(after.cgHeight).toBeLessThan(before.cgHeight);
    expect(after.rideLow).toBeGreaterThan(1);
    expect(p.wallet.coins).toBe(100_000 - 2 * 800 - 3 * 1000);
    const broke = { ...newProfile(), wallet: { coins: 1000, researchTenths: 0, medals: 0 } };
    expect(buyMod(broke, "machine-001", "aero", 2).ok).toBe(false); // 2 × 1200 > 1000
  });

  it("paint and nickname are free and validated", () => {
    const p = newProfile();
    expect(setLook(p, "machine-001", { paint: "red" }).ok).toBe(false);
    const r = ok(setLook(p, "machine-001", { paint: "#ff3300", nickname: "ブルーサンダー" }));
    expect(r.profile.machineMods["machine-001"].paint).toBe("#ff3300");
  });

  it("a custom car uses a lineup body, its own chassis, and can race", () => {
    let p = rich(newProfile());
    p = ok(createCustomMachine(p, { name: "マイマシン", baseModel: "machine-005", chassis: "double", maxTireMm: 31, now: 3 })).profile;
    const id = p.customMachines[0].id;
    setCustomContent(p);
    expect(lineupEntry(id).chassis).toBe("double");
    expect(machineModelId(id)).toBe("machine-005");
    p = { ...p, machineId: id };
    const m = machineFor(p);
    expect(m.motor.id).toBe("motor-standard-pro"); // the double-shaft starter motor is fitted
  });
});
