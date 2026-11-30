"use client";

import LoadingScreen from "@/components/ui/LoadingScreen";
import Link from "next/link";
import { useGame } from "@/stores/gameStore";
import { formatDuration } from "@/game/study/timer";
import { dayKey } from "@/game/economy/rewards";
import { machineDisplayName, machineThumbnail } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";

const ITEM_LABELS: Record<string, string> = {
  "material-box": "素材箱",
  "parts-box": "パーツ箱",
  "special-parts-box": "特別パーツ箱",
};

export default function HomeScreen() {
  const { hydrated, profile, active } = useGame();
  if (!hydrated) {
    return <LoadingScreen label="セーブデータを読み込み中" />;
  }
  const todayMs = profile.day.key === dayKey(Date.now()) ? profile.day.studyMs : 0;
  const items = Object.entries(profile.inventory).filter(([, n]) => n > 0);

  return (
    <div className="min-h-[100dvh] bg-[#0a0c11] text-zinc-100">
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
        <header className="pt-2">
          <div className="text-xs tracking-[0.3em] text-sky-300">STUDY × MINI 4WD</div>
          <h1 className="text-2xl font-semibold">勉強サーキット</h1>
        </header>

        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#121a2b] to-[#0c0f16]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={asset(machineThumbnail(profile.machineId))} decoding="async" alt={machineDisplayName(profile.machineId)} className="h-44 w-full object-cover opacity-90" />
          <div className="absolute bottom-2 left-3 text-sm font-semibold">{machineDisplayName(profile.machineId)}</div>
          <Link href="/garage" className="absolute bottom-2 right-3 rounded-lg bg-black/60 px-3 py-1 text-xs backdrop-blur">
            ガレージ →
          </Link>
        </div>

        {/* new race: course → machine → study; a race in progress goes straight back to it */}
        <Link href={active ? "/study" : "/race"} className="rounded-2xl bg-emerald-400 py-4 text-center text-lg font-semibold text-black">
          {active ? "勉強を続ける（走行中）" : "レースを始める"}
          {!active && <div className="text-xs font-normal">コース → マシンを選んで勉強スタート</div>}
        </Link>

        <nav className="grid grid-cols-4 gap-2 text-center text-xs font-semibold">
          {[
            ["/courses", "courses", "コース"],
            ["/builder", "builder", "コース作成"],
            ["/workshop", "workshop", "ワークショップ"],
            ["/shop", "shop", "ショップ"],
            ["/garage", "garage", "ガレージ"],
            ["/research", "research", "研究所"],
            ["/settings", "settings", "画質設定"],
          ].map(([href, icon, label]) => (
            <Link key={href} href={href} className="flex flex-col items-center gap-1 rounded-2xl bg-white/[0.06] py-2.5 ring-1 ring-white/5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={asset(`/images/ui/icon-${icon}.webp`)} alt="" className="h-12 w-12 rounded-xl" />
              <span>{label}</span>
            </Link>
          ))}
        </nav>

        <div className="grid grid-cols-3 gap-2 text-center">
          <Card label="コイン" value={profile.wallet.coins.toLocaleString()} accent="text-amber-300" />
          <Link href="/research"><Card label="研究pt → 研究所" value={(profile.wallet.researchTenths / 10).toFixed(1)} accent="text-sky-300" /></Link>
          <Link href="/research"><Card label="メダル → 交換所" value={`${profile.wallet.medals}`} accent="text-fuchsia-300" /></Link>
        </div>
        <div className="grid grid-cols-2 gap-2 text-center">
          <Card label="今日の勉強" value={formatDuration(todayMs)} />
          <Card label="累計" value={`${(profile.lifetimeStudyMs / 3_600_000).toFixed(1)} 時間`} />
        </div>

        {items.length > 0 && (
          <section className="rounded-2xl bg-white/5 p-3">
            <div className="mb-1 flex justify-between text-xs text-zinc-400"><span>持ち物</span><Link href="/shop" className="text-sky-300">ショップで開ける →</Link></div>
            <div className="flex flex-wrap gap-2 text-sm">
              {items.map(([id, n]) => (
                <span key={id} className="rounded-lg bg-white/10 px-2 py-1">
                  🎁 {ITEM_LABELS[id] ?? id} ×{n}
                </span>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-2xl bg-white/5 p-3">
          <div className="mb-2 text-xs text-zinc-400">最近の走行</div>
          {profile.history.length === 0 ? (
            <div className="text-sm text-zinc-500">まだ記録がありません。勉強をはじめるとマシンが走ります。</div>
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
        </section>
      </div>
    </div>
  );
}

function Card({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-2xl bg-white/5 px-2 py-3">
      <div className="text-[11px] text-zinc-400">{label}</div>
      <div className={`font-mono text-lg font-semibold ${accent ?? ""}`}>{value}</div>
    </div>
  );
}
