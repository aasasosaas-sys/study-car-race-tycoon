"use client";

import { useEffect } from "react";
import { useThree } from "@react-three/fiber";

/**
 * Caps the render rate of a Canvas (saves battery / heat on phones).
 * fps = 0 → unlimited (the normal requestAnimationFrame loop).
 * Implemented by switching the Canvas to frameloop="never" and advancing it from our own
 * rAF loop only when enough time has passed.
 */
export default function FrameLimiter({ fps }: { fps: number }) {
  const get = useThree((s) => s.get);

  useEffect(() => {
    const state = get();
    if (!fps) {
      if (state.frameloop !== "always") state.setFrameloop("always");
      return;
    }
    state.setFrameloop("never");
    const interval = 1000 / fps;
    let last = 0;
    let first = true;
    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      const elapsed = t - last;
      if (elapsed < interval - 0.5) return;
      last = t - (elapsed % interval);
      const s = get();
      // setFrameloop("never") zeroes the clock; seed it so the first useFrame delta is one interval, not "seconds since load"
      if (first) {
        s.clock.elapsedTime = t / 1000 - interval / 1000;
        first = false;
      }
      s.advance(t / 1000, true);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      get().setFrameloop("always");
    };
  }, [fps, get]);

  return null;
}
