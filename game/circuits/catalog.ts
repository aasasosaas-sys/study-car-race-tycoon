import type { Course } from "./course";

const SLOPE_DEG = 8;
const slopeRun = 2 * Math.cos((SLOPE_DEG * Math.PI) / 180); // horizontal length of the up+down slope

/**
 * Starter circuit (closed loop, ~14.3 m per lap): long front straight, two hairpins,
 * a small hill on the back straight.
 */
export const TRAINING_CIRCUIT: Course = {
  id: "training-circuit",
  name: "トレーニングサーキット",
  segments: [
    { kind: "straight", length: 2.4 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "straight", length: 1.2 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "slope", length: 1.0, gradeDeg: SLOPE_DEG },
    { kind: "slope", length: 1.0, gradeDeg: -SLOPE_DEG },
    { kind: "straight", length: 2.4 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "straight", length: 1.2 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    // closes the loop: top run (slopes + straight) == bottom run (2.4 + this)
    { kind: "straight", length: slopeRun },
  ],
};

export const COURSES: Course[] = [TRAINING_CIRCUIT];
