"use client";

import { useEffect } from "react";
import { useSettings } from "../stores/settingsStore";
import { setMasterVolume } from "./context";

/** Applies the saved sound on/off and volume to the master bus; returns whether sound is on. */
export function useSoundSettings(): boolean {
  const on = useSettings((s) => s.soundOn);
  const vol = useSettings((s) => s.soundVolume);
  useEffect(() => setMasterVolume(on ? vol : 0), [on, vol]);
  return on;
}
