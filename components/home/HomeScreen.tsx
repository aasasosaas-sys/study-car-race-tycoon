"use client";

/**
 * Home: the selected machine on a lit plinth in the garage, a big "start race" banner, the menu,
 * wallet and study stats, and a bottom tab bar. The whole screen takes the machine's theme colour
 * (its body colour, or the player's paint) through the CSS variable --ac.
 */
import LoadingScreen from "@/components/ui/LoadingScreen";
import Link from "next/link";
import { useState, type CSSProperties, type ReactNode } from "react";
import { useGame } from "@/stores/gameStore";
import { formatDuration } from "@/game/study/timer";
import { dayKey } from "@/game/economy/rewards";
import { lineupEntry, machineColor, machineDisplayName, machineHero } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";

const ITEM_LABELS: Record<string, string> = {
  "material-box": "素材箱",
  "parts-box": "パーツ箱",
  "special-parts-box": "特別パーツ箱",
};

const MENU_TOP: [string, string, string][] = [
  ["/courses", "courses", "コース"],
  ["/builder", "builder", "コース作成"],
  ["/workshop", "workshop", "ワークショップ"],
  ["/shop", "shop", "ショップ"],
];
const MENU_BOTTOM: [string, string, string][] = [
  ["/garage", "garage", "ガレージ"],
  ["/research", "research", "研究所"],
  ["/settings", "settings", "画質設定"],
];

/** Panel with cut corners and a glowing edge in the theme colour. */
function Chamfer({ children, cut = 12, className = "", inner = "", strong = false }: { children: ReactNode; cut?: number; className?: string; inner?: string; strong?: boolean }) {
  const clip = `polygon(${cut}px 0, 100% 0, 100% calc(100% - ${cut}px), calc(100% - ${cut}px) 100%, 0 100%, 0 ${cut}px)`;
  return (
    <div className={`${strong ? "drop-shadow-[0_0_10px_color-mix(in_srgb,var(--ac)_55%,transparent)]" : ""} ${className}`}>
      <div
        className="h-full p-px"
        style={{ clipPath: clip, background: strong ? "linear-gradient(135deg, var(--ac), color-mix(in srgb, var(--ac) 35%, transparent) 60%, var(--ac))" : "linear-gradient(135deg, color-mix(in srgb, var(--ac) 70%, transparent), rgba(255,255,255,0.06) 45%, color-mix(in srgb, var(--ac) 45%, transparent))" }}
      >
        <div className={`h-full bg-gradient-to-b from-[#121826] to-[#0a0e16] ${inner}`} style={{ clipPath: clip }}>
          {children}
        </div>
      </div>
    </div>
  );
}

export default function HomeScreen() {
  const { hydrated, profile, active, selectMachine } = useGame();
  const [error, setError] = useState<string | null>(null);
  if (!hydrated) {
    return <LoadingScreen label="セーブデータを読み込み中" />;
  }
  const todayMs = profile.day.key === dayKey(Date.now()) ? profile.day.studyMs : 0;
  const items = Object.entries(profile.inventory).filter(([, n]) => n > 0);
  const owned = profile.machinesOwned;
  const idx = Math.max(0, owned.indexOf(profile.machineId));
  const id = profile.machineId;
  const entry = lineupEntry(id);
  const ac = machineColor(id);
  const swap = (d: number) => {
    if (owned.length < 2) return;
    setError(selectMachine(owned[(idx + d + owned.length) % owned.length]));
  };
  const raceHref = active ? "/study" : "/race";

  return (
    <div className="min-h-[100dvh] bg-[#070a10] pb-28 text-zinc-100" style={{ "--ac": ac } as CSSProperties}>
      {/* theme glow behind everything */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_50%_20%,color-mix(in_srgb,var(--ac)_18%,transparent),transparent_60%)] transition-colors duration-700" />
      <div className="relative mx-auto flex max-w-xl flex-col gap-3">
        {/* hero */}
        <section className="relative h-[22rem] overflow-hidden sm:h-[24rem]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset("/images/garage/backdrop-garage.webp")} alt="" className="absolute inset-0 h-full w-full object-cover opacity-70" decoding="async" />
          <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgba(7,10,16,0.75),transparent_30%,transparent_60%,#070a10)]" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_70%,color-mix(in_srgb,var(--ac)_22%,transparent),transparent_55%)]" />
          <header className="absolute left-4 top-4 z-10">
            <div className="text-[11px] font-bold tracking-[0.3em] text-[var(--ac)] [filter:brightness(1.3)]">STUDY × MINI 4WD</div>
            <h1 className="flex items-center gap-2 text-3xl font-black italic tracking-wide drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]">
              勉強サーキット
              <span className="flex gap-1">
                {[0, 1, 2].map((i) => (
                  <span key={i} className="h-5 w-2 -skew-x-[25deg] bg-[var(--ac)]" style={{ opacity: 1 - i * 0.25 }} />
                ))}
              </span>
            </h1>
          </header>
          {/* plinth */}
          <div className="absolute bottom-16 left-1/2 h-16 w-[86%] -translate-x-1/2 rounded-[50%] border-2 border-[var(--ac)] bg-[radial-gradient(ellipse,#1a2030,#0b0f18_70%)] shadow-[0_0_24px_color-mix(in_srgb,var(--ac)_70%,transparent),inset_0_0_18px_color-mix(in_srgb,var(--ac)_40%,transparent)]" />
          <div className="absolute bottom-[4.6rem] left-1/2 h-8 w-[62%] -translate-x-1/2 rounded-[50%] bg-black/70 blur-md" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            key={id}
            src={asset(machineHero(id))}
            alt={machineDisplayName(id)}
            decoding="async"
            style={{ bottom: "3.4rem" }}
            className="absolute left-1/2 w-[80%] max-w-[30rem] -translate-x-1/2 animate-[fadein_0.4s_ease-out] drop-shadow-[0_10px_20px_rgba(0,0,0,0.6)]"
          />
          {owned.length > 1 && (
            <>
              <button onClick={() => swap(-1)} disabled={!!active} aria-label="前のマシン" className="absolute left-1 top-1/2 z-10 -translate-y-1/2 p-3 text-3xl font-thin text-white/80 disabled:opacity-30">
                ‹
              </button>
              <button onClick={() => swap(1)} disabled={!!active} aria-label="次のマシン" className="absolute right-1 top-1/2 z-10 -translate-y-1/2 p-3 text-3xl font-thin text-white/80 disabled:opacity-30">
                ›
              </button>
            </>
          )}
          {/* name plate */}
          <div className="absolute bottom-3 left-3 z-10 max-w-[62%]">
            <div className="flex">
              <div className="w-1.5 -skew-x-[18deg] bg-[var(--ac)]" />
              <div className="-skew-x-[18deg] bg-black/65 px-4 py-1.5 backdrop-blur-sm">
                <div className="skew-x-[18deg]">
                  <div className="truncate text-xl font-black italic">{machineDisplayName(id)}</div>
                  <div className="truncate text-[11px] text-zinc-300">{entry.tagline}</div>
                </div>
              </div>
            </div>
          </div>
          <Link href="/garage" className="absolute bottom-4 right-3 z-10">
            <Chamfer cut={8} inner="px-3 py-1.5 text-xs font-semibold">
              ガレージ →
            </Chamfer>
          </Link>
          {owned.length > 1 && (
            <div className="absolute bottom-0.5 left-1/2 z-10 flex -translate-x-1/2 gap-1.5">
              {owned.length <= 8 ? owned.map((m) => <span key={m} className={`h-1.5 w-1.5 rounded-full ${m === id ? "bg-[var(--ac)]" : "bg-white/25"}`} />) : <span className="text-[10px] text-zinc-400">{idx + 1} / {owned.length}</span>}
            </div>
          )}
        </section>

        <div className="flex flex-col gap-3 px-3">
          {error && <div className="rounded-lg bg-rose-500/20 px-3 py-1.5 text-xs text-rose-100" onClick={() => setError(null)}>{error}</div>}

          {/* start race */}
          <Link href={raceHref}>
            <Chamfer cut={18} strong inner="relative overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={asset("/images/circuits/backdrop-hall.webp")} alt="" className="absolute inset-y-0 right-0 h-full w-2/3 object-cover opacity-35 [mask-image:linear-gradient(to_right,transparent,black)]" decoding="async" />
              <div className="relative flex items-center gap-3 px-5 py-4">
                <span className="text-4xl">🏁</span>
                <div>
                  <div className="text-2xl font-black italic tracking-wide">{active ? "レースに戻る" : "レースを始める"}</div>
                  <div className="text-xs text-zinc-300">
                    <span className="text-[var(--ac)]">»</span> {active ? "走行中のレース（勉強中）を続ける" : "コース → マシンを選んで勉強スタート"} <span className="text-[var(--ac)]">»</span>
                  </div>
                </div>
              </div>
            </Chamfer>
          </Link>

          {/* menu */}
          <nav className="grid grid-cols-4 gap-2">
            {MENU_TOP.map(([href, icon, label]) => (
              <MenuCard key={href} href={href} icon={icon} label={label} />
            ))}
          </nav>
          <nav className="grid grid-cols-3 gap-2">
            {MENU_BOTTOM.map(([href, icon, label]) => (
              <MenuCard key={href} href={href} icon={icon} label={label} />
            ))}
          </nav>

          {/* wallet */}
          <div className="grid grid-cols-3 gap-2">
            <Stat icon="🪙" label="コイン" value={profile.wallet.coins.toLocaleString()} tone="text-amber-300" />
            <Link href="/research">
              <Stat icon="⚛" label="研究pt → 研究所" value={(profile.wallet.researchTenths / 10).toFixed(1)} tone="text-cyan-300" />
            </Link>
            <Link href="/research">
              <Stat icon="🏅" label="メダル → 交換所" value={`${profile.wallet.medals}`} tone="text-fuchsia-300" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Stat icon="⏱" label="今日の勉強" value={formatDuration(todayMs)} big />
            <Stat icon="📊" label="累計" value={`${(profile.lifetimeStudyMs / 3_600_000).toFixed(1)} 時間`} big />
          </div>

          {items.length > 0 && (
            <Chamfer inner="p-3">
              <div className="mb-1 flex justify-between text-xs text-zinc-400">
                <span>持ち物</span>
                <Link href="/shop" className="text-[var(--ac)]">ショップで開ける →</Link>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                {items.map(([k, n]) => (
                  <span key={k} className="rounded-lg bg-white/10 px-2 py-1">
                    🎁 {ITEM_LABELS[k] ?? k} ×{n}
                  </span>
                ))}
              </div>
            </Chamfer>
          )}

          <Chamfer inner="p-3">
            <div className="mb-2 text-xs text-zinc-400">最近の走行</div>
            {profile.history.length === 0 ? (
              <div className="text-sm text-zinc-500">まだ記録がありません。レースを始めると、勉強した時間だけマシンが走ります。</div>
            ) : (
              <ul className="divide-y divide-white/5 text-sm">
                {profile.history.slice(0, 5).map((h) => (
                  <li key={h.id} className="flex justify-between py-1.5">
                    <span className="text-zinc-400">{new Date(h.endedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
                    <span className="font-mono">{formatDuration(h.studyMs, false)}</span>
                    <span>{h.laps}周</span>
                    <span className="text-amber-300">+{h.coins}</span>
                  </li>
                ))}
              </ul>
            )}
          </Chamfer>
        </div>
      </div>

      {/* bottom tab bar */}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-[color-mix(in_srgb,var(--ac)_45%,transparent)] bg-[#0a0e16]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto grid max-w-xl grid-cols-5 text-center text-[11px]">
          {[
            ["/", "🏠", "ホーム"],
            [raceHref, "🏁", "レース"],
            ["/garage", "🏎", "マシン"],
            ["/research", "⚗", "研究所"],
            ["/settings", "⚙", "設定"],
          ].map(([href, icon, label], i) => (
            <Link key={label} href={href} className={`flex flex-col items-center gap-0.5 py-2 ${i === 0 ? "text-[var(--ac)] [filter:brightness(1.3)]" : "text-zinc-400"}`}>
              <span className="text-xl leading-none">{icon}</span>
              {label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}

function MenuCard({ href, icon, label }: { href: string; icon: string; label: string }) {
  return (
    <Link href={href} className="block">
      <Chamfer cut={10} inner="flex flex-col items-center gap-1 px-1 py-2.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={asset(`/images/ui/icon-${icon}.webp`)} alt="" className="h-12 w-12" decoding="async" />
        <span className="text-xs font-semibold">{label}</span>
      </Chamfer>
    </Link>
  );
}

function Stat({ icon, label, value, tone = "", big = false }: { icon: string; label: string; value: string; tone?: string; big?: boolean }) {
  return (
    <Chamfer cut={10} inner="flex h-full items-center gap-2 px-3 py-2.5">
      <span className={big ? "text-2xl" : "text-lg"}>{icon}</span>
      <div className="min-w-0">
        <div className="truncate text-[10px] text-zinc-400">{label}</div>
        <div className={`truncate font-mono font-semibold ${big ? "text-xl" : "text-lg"} ${tone}`}>{value}</div>
      </div>
    </Chamfer>
  );
}
