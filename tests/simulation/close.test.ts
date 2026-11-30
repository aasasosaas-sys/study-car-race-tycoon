import { describe, expect, it } from "vitest";
import { closeLoop, findOverlaps } from "../../game/circuits/close";
import { courseGeometry } from "../../game/circuits/geometry";
import { COURSES } from "../../game/circuits/catalog";
import type { Segment } from "../../game/circuits/course";

const closed = (segs: Segment[]) => {
  const g = courseGeometry({ id: "t", name: "t", segments: segs });
  return { pos: g.closureError, head: g.headingError };
};

describe("closeLoop", () => {
  const layouts: Segment[][] = [
    [{ kind: "straight", length: 2 }, { kind: "corner", radius: 0.5, angleDeg: 120 }, { kind: "straight", length: 1 }],
    [{ kind: "straight", length: 1 }, { kind: "corner", radius: 0.4, angleDeg: -150 }, { kind: "corner", radius: 0.4, angleDeg: 180 }, { kind: "straight", length: 1.5 }],
    [{ kind: "straight", length: 3 }, { kind: "corner", radius: 0.5, angleDeg: 200 }, { kind: "slope", length: 1, gradeDeg: 10 }, { kind: "straight", length: 1 }],
    [{ kind: "corner", radius: 0.5, angleDeg: 90 }, { kind: "straight", length: 4 }, { kind: "corner", radius: 0.5, angleDeg: 90 }, { kind: "corner", radius: 0.5, angleDeg: -45 }],
  ];
  it.each(layouts.map((l, i) => [i, l] as const))("closes free-form layout %i in position, heading and height", (_, l) => {
    const c = closed(closeLoop(l, { radius: 0.5 }));
    expect(c.pos).toBeLessThan(1e-6);
    expect(c.head).toBeLessThan(1e-6);
  });
});

describe("track overlaps", () => {
  it.each(COURSES.map((c) => [c.id, c] as const))("%s never crosses itself at the same height", (_, c) => {
    expect(findOverlaps(c.segments)).toEqual([]);
  });
});
