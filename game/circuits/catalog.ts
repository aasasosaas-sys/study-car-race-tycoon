import type { Course } from "./course";

/** Starter circuit: two hairpins, a hill and a long back straight (~15.6 m per lap). */
export const TRAINING_CIRCUIT: Course = {
  id: "training-circuit",
  name: "トレーニングサーキット",
  segments: [
    { kind: "straight", length: 2.4 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "straight", length: 1.2 },
    { kind: "corner", radius: 0.5, angleDeg: 90 },
    { kind: "slope", length: 1.0, gradeDeg: 8 },
    { kind: "slope", length: 1.0, gradeDeg: -8 },
    { kind: "straight", length: 2.4 },
    { kind: "corner", radius: 0.42, angleDeg: 90 },
    { kind: "straight", length: 1.2 },
    { kind: "corner", radius: 0.42, angleDeg: 90 },
    { kind: "straight", length: 1.4 },
  ],
};

export const COURSES: Course[] = [TRAINING_CIRCUIT];
