/** Machine + camera positions written by the 3D view every frame, read by the audio engine. */
import type { Spatial } from "./sampleEngine";

export const spatial: Spatial & { fresh: boolean } = {
  machine: [0, 0, 0],
  camera: [0, 1, 2],
  forward: [0, 0, -1],
  up: [0, 1, 0],
  fresh: false,
};
