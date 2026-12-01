"use client";

/**
 * The bottom tab bar (ホーム/レース/タイムアタック/マシン/研究所/フレンド/設定), on every screen (it lives in the root layout). Coloured like the home screen after the
 * current machine (--ac). Its height is the CSS variable --tabbar; screens size themselves with the
 * `h-screen-tab` / `min-h-screen-tab` classes so nothing ends up under it. An in-flow spacer keeps the end of
 * scrolling pages above it.
 */
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";
import { useGame } from "@/stores/gameStore";
import { machineColor } from "@/game/machines/lineup";

const TABS: { key: string; icon: string; label: string; match: string[] }[] = [
  { key: "home", icon: "🏠", label: "ホーム", match: ["/"] },
  { key: "race", icon: "🏁", label: "レース", match: ["/race", "/study", "/courses", "/builder"] },
  { key: "timeattack", icon: "⏱", label: "タイム\nアタック", match: ["/timeattack"] },
  { key: "machine", icon: "🏎", label: "マシン", match: ["/garage", "/shop", "/workshop", "/machining"] },
  { key: "research", icon: "⚗", label: "研究所", match: ["/research"] },
  { key: "friends", icon: "👥", label: "フレンド", match: ["/friends"] },
  { key: "settings", icon: "⚙", label: "設定", match: ["/settings"] },
];

const HREF: Record<string, string> = { timeattack: "/timeattack", home: "/", machine: "/garage", research: "/research", friends: "/friends", settings: "/settings" };

export default function TabBar() {
  const path = usePathname() ?? "/";
  const active = useGame((s) => !!s.active);
  const machineId = useGame((s) => s.profile.machineId);
  // machineColor reads the player's paint from the profile registry, so follow profile changes too
  useGame((s) => s.profile.machineMods);
  const ac = machineColor(machineId);
  const current = TABS.find((t) => t.match.some((m) => (m === "/" ? path === "/" : path === m || path.startsWith(`${m}/`))))?.key;
  return (
    <>
      <div aria-hidden className="h-[var(--tabbar)] shrink-0" />
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[color-mix(in_srgb,var(--ac)_45%,transparent)] bg-[#0a0e16]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
        style={{ "--ac": ac } as CSSProperties}
      >
        <div className="mx-auto grid h-14 max-w-xl text-center text-[11px]" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.key === "race" ? (active ? "/study" : "/race") : HREF[t.key]}
              aria-current={current === t.key ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 ${current === t.key ? "text-[var(--ac)] [filter:brightness(1.3)]" : "text-zinc-400"}`}
            >
              <span className="text-xl leading-none">{t.icon}</span>
              <span className="whitespace-pre-line text-[10px] leading-[1.1]">{t.label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
