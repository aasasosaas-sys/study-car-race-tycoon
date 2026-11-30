import { describe, expect, it } from "vitest";
import { COURSES, TRAINING_CIRCUIT } from "../../game/circuits/catalog";
import { compileCourse, type Course } from "../../game/circuits/course";
import { courseGeometry } from "../../game/circuits/geometry";
import { isCourseUnlocked, selectCourse } from "../../game/circuits/unlock";
import { MACHINE_001 } from "../../game/machines/catalog";
import { newProfile } from "../../game/player/profile";
import { cornerSpeedLimit, gapMinSpeed, jumpSpeedLimit, simulate, waveSpeedLimit } from "../../game/simulation/run";

const run = (course: Course, minutes = 5) =>
  simulate({ machine: MACHINE_001, course, intervals: [{ kind: "study", start: 0, end: minutes * 60_000 }], battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });

describe("course catalog", () => {
  it.each(COURSES.map((c) => [c.id, c] as const))("%s is a closed loop", (_, c) => {
    const g = courseGeometry(c);
    expect(g.closureError).toBeLessThan(1e-6);
    expect(g.headingError).toBeLessThan(1e-9);
    expect(g.lapLength).toBeCloseTo(compileCourse(c).lapLength, 9);
  });

  it("ids are unique and the first course is free", () => {
    expect(new Set(COURSES.map((c) => c.id)).size).toBe(COURSES.length);
    expect(COURSES[0].unlockHours ?? 0).toBe(0);
  });

  it("the starter machine finishes the early courses without flying off", () => {
    for (const c of COURSES.filter((x) => (x.unlockHours ?? 0) <= 1)) {
      const r = run(c);
      expect(r.courseOuts, c.id).toBe(0);
      expect(r.laps, c.id).toBeGreaterThan(10);
    }
  });

  it("is deterministic on every course", () => {
    for (const c of COURSES) expect(run(c, 2)).toEqual(run(c, 2));
  });
});

describe("section physics", () => {
  it("a bank raises the corner limit", () => {
    expect(cornerSpeedLimit(MACHINE_001, 0.5, (20 * Math.PI) / 180)).toBeGreaterThan(cornerSpeedLimit(MACHINE_001, 0.5));
  });

  it("heavier machines survive faster waves and jumps", () => {
    const heavy = { ...MACHINE_001, baseMassKg: MACHINE_001.baseMassKg + 0.05 };
    expect(waveSpeedLimit(heavy, 2)).toBeGreaterThan(waveSpeedLimit(MACHINE_001, 2));
    expect(jumpSpeedLimit(heavy, 0.2, 0.9)).toBeGreaterThan(jumpSpeedLimit(MACHINE_001, 0.2, 0.9));
  });

  it("a washboard costs speed", () => {
    const flat: Course = { id: "flat", name: "flat", segments: [{ kind: "straight", length: 3 }, { kind: "corner", radius: 1, angleDeg: 180 }, { kind: "straight", length: 3 }, { kind: "corner", radius: 1, angleDeg: 180 }] };
    const rough: Course = { ...flat, id: "rough", segments: [{ kind: "wave", length: 3, amplitude: 0.01, wavelength: 0.12, style: "washboard" }, ...flat.segments.slice(1)] };
    expect(run(rough, 2).distanceM).toBeLessThan(run(flat, 2).distanceM);
  });

  it("a jump taken too fast flies off", () => {
    const jumpy: Course = {
      id: "jumpy",
      name: "jumpy",
      segments: [
        { kind: "straight", length: 3 },
        { kind: "jump", rampLength: 0.1, rampDeg: 30, landLength: 0.2 },
        { kind: "corner", radius: 1.2, angleDeg: 180 },
        { kind: "straight", length: 3 + 0.1 * Math.cos(Math.PI / 6) + 0.2 * Math.cos(Math.asin((0.1 * 0.5) / 0.2)) },
        { kind: "corner", radius: 1.2, angleDeg: 180 },
      ],
    };
    expect(courseGeometry(jumpy).closureError).toBeLessThan(1e-6);
    expect(run(jumpy, 2).courseOuts).toBeGreaterThan(0);
  });
});

describe("hard sections", () => {
  const oval = (straight: Course["segments"]): Course => ({
    id: "t",
    name: "t",
    segments: [...straight, { kind: "corner", radius: 1.2, angleDeg: 180 }, { kind: "straight", length: 3 }, { kind: "corner", radius: 1.2, angleDeg: 180 }],
  });

  it("a reverse bank lowers the corner limit", () => {
    expect(cornerSpeedLimit(MACHINE_001, 0.5, (-10 * Math.PI) / 180)).toBeLessThan(cornerSpeedLimit(MACHINE_001, 0.5));
  });

  it("a gap needs a minimum take-off speed", () => {
    expect(gapMinSpeed(0.25, 0.2)).toBeGreaterThan(1.5);
    expect(gapMinSpeed(0.25, 0.4)).toBeGreaterThan(gapMinSpeed(0.25, 0.2));
  });

  it("a climb too steep for the motor stops the machine; the marshal lifts it past and the race goes on", () => {
    const wall: Course = oval([
      { kind: "straight", length: 0.6 },
      { kind: "slope", length: 0.6, gradeDeg: 70 },
      { kind: "slope", length: 0.6, gradeDeg: -70 },
      { kind: "straight", length: 3 - 0.6 - 2 * 0.6 * Math.cos((70 * Math.PI) / 180) },
    ]);
    expect(courseGeometry(wall).closureError).toBeLessThan(1e-6);
    const r = run(wall, 2);
    expect(r.courseOuts).toBeGreaterThan(0);
    expect(r.laps).toBeGreaterThan(3);
  });
});

describe("course unlock", () => {
  it("locks courses until the study hours are reached", () => {
    const p = newProfile();
    const locked = COURSES.find((c) => (c.unlockHours ?? 0) > 0)!;
    expect(isCourseUnlocked(locked, p)).toBe(false);
    expect(selectCourse(p, locked.id).ok).toBe(false);
    const veteran = { ...p, lifetimeStudyMs: (locked.unlockHours ?? 0) * 3_600_000 };
    const r = selectCourse(veteran, locked.id);
    expect(r.ok && r.profile.courseId).toBe(locked.id);
    expect(selectCourse(p, TRAINING_CIRCUIT.id).ok).toBe(true);
  });
});
