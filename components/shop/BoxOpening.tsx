"use client";

/**
 * Box-opening show: the box drops in, shakes harder and harder with light leaking out, bursts open in a flash
 * (generated images public/images/boxes/*), then the reward pops up over turning light rays, coloured by
 * how good it is. Tap to skip ahead. The reward itself is decided before the show starts (store.openBox).
 */
import { useEffect, useState } from "react";
import type { BoxId, BoxReward } from "@/game/economy/boxes";
import { BOX_LABEL } from "@/game/economy/boxes";
import { getPart } from "@/game/parts/catalog";
import { PART_IMAGES } from "@/game/parts/partImages";
import { asset } from "@/lib/assetPath";

export const BOX_IMAGE: Record<BoxId, string> = {
  "material-box": "/images/boxes/box-material.webp",
  "parts-box": "/images/boxes/box-parts.webp",
  "special-parts-box": "/images/boxes/box-special.webp",
};

type Phase = "drop" | "shake" | "burst" | "reveal";

/** colour of the light: parts by rarity, coins gold, research cyan */
function glowOf(reward: BoxReward): { color: string; title: string } {
  if (reward.kind === "coins") return { color: "#fbbf24", title: "コイン" };
  if (reward.kind === "research") return { color: "#22d3ee", title: "研究ポイント" };
  const rarity = getPart(reward.partId)?.rarity ?? "common";
  if (reward.kind === "duplicate") return { color: "#94a3b8", title: "所持済みのパーツ" };
  return rarity === "epic" ? { color: "#e879f9", title: "EPIC パーツ！" } : rarity === "rare" ? { color: "#38bdf8", title: "RARE パーツ" } : { color: "#a5b4fc", title: "パーツ" };
}

export default function BoxOpening({
  box,
  reward,
  label,
  remaining,
  onAgain,
  onClose,
}: {
  box: BoxId;
  reward: BoxReward;
  label: string;
  /** boxes of this kind left after this one */
  remaining: number;
  onAgain: () => void;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("drop");
  const glow = glowOf(reward);
  const special = box === "special-parts-box";

  useEffect(() => {
    const t: number[] = [];
    if (phase === "drop") t.push(window.setTimeout(() => setPhase("shake"), 550));
    if (phase === "shake") t.push(window.setTimeout(() => setPhase("burst"), special ? 1500 : 1150));
    if (phase === "burst") t.push(window.setTimeout(() => setPhase("reveal"), 520));
    return () => t.forEach(clearTimeout);
  }, [phase, special]);

  const skip = () => {
    if (phase === "drop" || phase === "shake") setPhase("burst");
    else if (phase === "burst") setPhase("reveal");
  };

  const partId = reward.kind === "part" || reward.kind === "duplicate" ? reward.partId : null;
  const part = partId ? getPart(partId) : undefined;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-[#05070c]/95 backdrop-blur-sm" onClick={skip} role="dialog" aria-label={`${BOX_LABEL[box]}を開ける`}>
      {/* soft coloured haze that grows while it shakes, and turning light rays behind the reward (centred by flex) */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <div
          className="absolute rounded-full transition-all duration-700"
          style={{
            width: "42rem",
            height: "42rem",
            background: `radial-gradient(circle, ${phase === "reveal" ? glow.color : special ? "#c026d3" : "#2563eb"}55, transparent 62%)`,
            opacity: phase === "drop" ? 0.3 : phase === "shake" ? 0.7 : 1,
            transform: `scale(${phase === "reveal" ? 1.15 : phase === "shake" ? 0.9 : 0.7})`,
          }}
        />
        {(phase === "burst" || phase === "reveal") && (
          <div
            className="absolute"
            style={{
              width: "60rem",
              height: "60rem",
              animation: "box-rays 9s linear infinite",
              background: `repeating-conic-gradient(from 0deg, ${glow.color}40 0deg 7deg, transparent 7deg 22deg)`,
              maskImage: "radial-gradient(circle, black 8%, transparent 55%)",
              WebkitMaskImage: "radial-gradient(circle, black 8%, transparent 55%)",
            }}
          />
        )}
      </div>

      <div className="relative flex flex-col items-center gap-4 px-6 text-center">
        <div className="text-xs tracking-[0.3em] text-zinc-400">{BOX_LABEL[box]}</div>

        <div className="relative h-64 w-64 sm:h-80 sm:w-80">
          {/* closed box: drops in, then shakes with light leaking out */}
          {(phase === "drop" || phase === "shake") && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={asset(BOX_IMAGE[box])}
              alt=""
              className={`absolute inset-0 h-full w-full object-contain [mask-image:radial-gradient(circle,black_55%,transparent_72%)] ${phase === "drop" ? "animate-[box-drop_0.55s_cubic-bezier(.2,1.4,.4,1)_both]" : special ? "animate-[box-shake-hard_0.5s_ease-in-out_infinite]" : "animate-[box-shake_0.45s_ease-in-out_infinite]"}`}
              style={phase === "shake" ? { filter: `drop-shadow(0 0 24px ${special ? "#e879f9" : "#38bdf8"}) brightness(1.15)` } : undefined}
            />
          )}
          {/* burst: the open box with light pouring out, and a white flash */}
          {phase === "burst" && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={asset("/images/boxes/box-open.webp")} alt="" className="absolute inset-0 h-full w-full animate-[box-burst_0.52s_ease-out_both] object-contain [mask-image:radial-gradient(circle,black_55%,transparent_72%)]" />
              <div className="pointer-events-none fixed inset-0 animate-[box-flash_0.52s_ease-out_both] bg-white" />
            </>
          )}
          {/* reward */}
          {phase === "reveal" && (
            <div className="absolute inset-0 flex animate-[box-pop_0.5s_cubic-bezier(.2,1.5,.4,1)_both] items-center justify-center">
              <div
                className="flex h-48 w-48 items-center justify-center rounded-3xl border-2 bg-[#0b1020] sm:h-56 sm:w-56"
                style={{ borderColor: glow.color, boxShadow: `0 0 40px ${glow.color}99, inset 0 0 30px ${glow.color}33` }}
              >
                {part && PART_IMAGES.has(part.id) ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={asset(`/images/parts/${part.id}.webp`)} alt={part.name} className="h-40 w-40 rounded-2xl object-cover sm:h-48 sm:w-48" />
                ) : reward.kind === "research" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={asset("/images/ui/icon-research.webp")} alt="" className="h-32 w-32" />
                ) : (
                  <span className="text-7xl">{reward.kind === "coins" ? "🪙" : "🔧"}</span>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="min-h-[5.5rem]">
          {phase === "reveal" ? (
            <div className="flex animate-[fadein_0.4s_ease-out_both] flex-col items-center gap-1">
              <div className="text-sm font-bold tracking-widest" style={{ color: glow.color }}>
                {glow.title}
              </div>
              <div className="text-xl font-black">{reward.kind === "coins" ? `+${reward.amount.toLocaleString()} コイン` : reward.kind === "research" ? `+${(reward.tenths / 10).toFixed(1)} pt` : part?.name}</div>
              {reward.kind === "duplicate" && <div className="text-xs text-zinc-400">もう持っているので コイン +{reward.coins.toLocaleString()} に</div>}
              {part && reward.kind === "part" && <div className="max-w-xs text-xs text-zinc-400">{part.description}</div>}
              <span className="sr-only">{label}</span>
            </div>
          ) : (
            <div className="text-xs text-zinc-500">タップでスキップ</div>
          )}
        </div>

        {phase === "reveal" && (
          <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
            {remaining > 0 && (
              <button onClick={onAgain} className="rounded-xl bg-fuchsia-500 px-5 py-2.5 text-sm font-bold text-black">
                もう1つ開ける（残り {remaining}）
              </button>
            )}
            <button onClick={onClose} className="rounded-xl bg-white/10 px-5 py-2.5 text-sm font-semibold">
              閉じる
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
