"use client";

/**
 * Faster loading:
 *  1. registers the service worker (production only: public/sw.js keeps loaded files on the device)
 *  2. while the player is on another screen, quietly loads what the race screen needs (its code, the
 *     selected machine's model, the venue props and textures) once the page is idle, so opening the race
 *     does not wait for the network. Runs once per page load, a few files at a time, low priority.
 */
import { useEffect } from "react";
import { useGame } from "@/stores/gameStore";
import { useGraphics } from "@/stores/settingsStore";
import { machineModelUrl } from "@/game/machines/lineup";
import { activeCharger } from "@/game/pit/chargers";
import { asset, BASE_PATH } from "@/lib/assetPath";

const VENUE = [
  "/images/circuits/backdrop-hall.webp",
  "/textures/track-lane.webp",
  "/textures/track-wall.webp",
  "/textures/track-mat.webp",
  "/textures/floor-carpet.webp",
  "/textures/pit-deck.webp",
  "/textures/gate-banner.webp",
  "/textures/banner-a.webp",
  "/textures/banner-b.webp",
  "/textures/banner-c.webp",
  "/models/props/start-gate.glb",
  "/models/props/lap-tower.glb",
  "/models/props/tool-cart.glb",
  "/models/props/motor.glb",
];

let warmed = false;

const idle = (fn: () => void, timeout = 3000) => {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(fn, { timeout });
  else setTimeout(fn, 1500);
};

async function warm(urls: string[]) {
  // the race screen's code first (the biggest wait), then the files, 3 at a time
  await Promise.allSettled([import("@/components/study/StudyScreen"), import("@/components/race/RaceView")]);
  const queue = [...urls];
  const worker = async () => {
    for (let u = queue.shift(); u; u = queue.shift()) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await fetch(u, { priority: "low" } as any).then((r) => r.arrayBuffer()).catch(() => undefined);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

export default function FastLoad() {
  const hydrated = useGame((s) => s.hydrated);
  const machineId = useGame((s) => s.profile.machineId);
  const charger = useGame((s) => s.profile.facilities);
  const g = useGraphics();

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!hydrated || warmed) return;
    // already on the race screen: it loads these itself
    // (the site itself lives under /study-car-race-tycoon/, so compare the path after the base path)
    if (location.pathname.slice(BASE_PATH.length).startsWith("/study")) return;
    // data saver / slow connection: don't spend the player's data
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const conn = (navigator as any).connection;
    if (conn?.saveData || /2g/.test(conn?.effectiveType ?? "")) return;
    const urls = [asset(machineModelUrl(machineId, g.raceLod)), asset(`/models/props/${activeCharger(charger).id}.glb`), ...VENUE.map(asset)];
    let cancelled = false;
    // wait a moment so the screen the player opened finishes first
    const t = window.setTimeout(
      () =>
        idle(() => {
          if (cancelled || warmed) return;
          warmed = true;
          void warm(urls);
        }),
      2000,
    );
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [hydrated, machineId, charger, g.raceLod]);

  return null;
}
