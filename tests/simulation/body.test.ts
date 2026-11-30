import { describe, expect, it } from "vitest";
import type { Course, Segment } from "../../game/circuits/course";
import { closeLoop } from "../../game/circuits/close";
import { MACHINE_001 } from "../../game/machines/catalog";
import { buildMachine } from "../../game/parts/build";
import { STARTER_PARTS } from "../../game/parts/catalog";
import { createSimulator, type SimState } from "../../game/simulation/run";

const course = (segs: Segment[]): Course => ({ id: "t", name: "t", segments: closeLoop(segs, { radius: 0.8, homeStraight: 1 }) });
const fast = buildMachine(MACHINE_001, { ...STARTER_PARTS, motor: "motor-hyper", roller: "roller-wide", plate: "plate-frp" });

function trace(c: Course, m = MACHINE_001, seconds = 40): SimState[] {
  const sim = createSimulator({ machine: m, course: c, battery: { soc: 1, wear: 0 }, facilities: { autoPitCharger: false }, recordSamples: false });
  const out: SimState[] = [];
  for (let t = 0; t < seconds * 1000; t += 20) {
    sim.advance("study", t, t + 20);
    out.push(sim.state());
  }
  return out;
}

describe("body physics", () => {
  it("settles on a flat straight with both tyres down", () => {
    const tr = trace(course([{ kind: "straight", length: 4 }]), MACHINE_001, 8);
    const late = tr.slice(-50);
    expect(late.every((s) => !s.airborne && s.lift < 0.002)).toBe(true);
  });

  it("a crest taken fast throws the machine into the air (no scripted jump)", () => {
    const hill: Segment[] = [{ kind: "straight", length: 3 }, { kind: "slope", length: 0.4, gradeDeg: 18 }, { kind: "slope", length: 0.4, gradeDeg: -18 }, { kind: "straight", length: 3 }];
    const slow = trace(course(hill), MACHINE_001, 20);
    const quick = trace(course(hill), fast, 20);
    const maxLift = (tr: SimState[]) => Math.max(...tr.map((s) => s.lift));
    expect(quick.some((s) => s.airborne)).toBe(true);
    expect(maxLift(quick)).toBeGreaterThan(maxLift(slow));
  });

  it("the brake sponge touches the road in a valley, not on a flat straight", () => {
    const braked = buildMachine(MACHINE_001, { ...STARTER_PARTS, brake: "brake-hard" });
    const valley: Segment[] = [{ kind: "straight", length: 3 }, { kind: "slope", length: 0.8, gradeDeg: 15 }, { kind: "straight", length: 0.4 }, { kind: "slope", length: 0.8, gradeDeg: -15 }, { kind: "straight", length: 3 }];
    const tr = trace(course(valley), braked, 30);
    expect(tr.some((s) => s.brakeOn)).toBe(true);
    const flat = trace(course([{ kind: "straight", length: 5 }]), braked, 6).slice(-40);
    expect(flat.some((s) => s.brakeOn)).toBe(false);
  });

  it("a mass damper calms the bouncing over humps", () => {
    const humps: Segment[] = [{ kind: "straight", length: 2 }, { kind: "bumps", length: 1.2, humps: 4, height: 0.02 }, { kind: "straight", length: 2 }];
    const air = (m = fast) => trace(course(humps), m, 30).filter((s) => s.airborne).length;
    const damped = buildMachine(MACHINE_001, { ...STARTER_PARTS, motor: "motor-hyper", roller: "roller-wide", plate: "plate-frp", damper: "damper-heavy" });
    expect(air(damped)).toBeLessThanOrEqual(air(fast));
  });
});
