"use client";

/**
 * Swap parts you own on the machine you race with (in the garage, the "マシン" tab): pick a category, tap a
 * part to fit it. Shows the test-run difference against what is fitted now (computed in the bench worker).
 * Buying stays in the shop.
 */
import { partTraitLabel } from "@/game/parts/traits";
import Link from "next/link";
import { useMemo, useState } from "react";
import LazyImg from "@/components/ui/LazyImg";
import { useBenches, type BenchJob } from "@/components/ui/useBenches";
import { useGame } from "@/stores/gameStore";
import { getCourse, getMachine } from "@/game/catalog";
import { buildMachine } from "@/game/parts/build";
import { CATEGORY_LABEL, PARTS, type PartCategory } from "@/game/parts/catalog";
import { fitEquipment, partFits } from "@/game/parts/compat";
import { PART_IMAGES } from "@/game/parts/partImages";
import { lineupEntry, machineDisplayName } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";

const CATEGORIES = Object.keys(CATEGORY_LABEL) as PartCategory[];

export default function PartsSwapPanel({ onClose }: { onClose: () => void }) {
  const { profile, active, equip } = useGame();
  const [cat, setCat] = useState<PartCategory>("motor");
  const [message, setMessage] = useState<string | null>(null);
  const id = profile.machineId;
  const entry = lineupEntry(id);
  const course = useMemo(() => getCourse(profile.courseId), [profile.courseId]);
  const base = useMemo(() => getMachine(id), [id]);
  const fitted = useMemo(() => fitEquipment(profile.parts.equipped, id, profile.parts.owned).equipped, [profile.parts.equipped, profile.parts.owned, id]);
  const choices = useMemo(
    () => PARTS.filter((p) => p.category === cat && (profile.parts.owned[p.id] ?? 0) > 0).map((p) => ({ p, fit: partFits(p, entry, fitted) })),
    [cat, profile.parts.owned, entry, fitted],
  );
  const jobs = useMemo(() => {
    const out: BenchJob[] = [{ id: "__current", machine: buildMachine(base, fitted, profile.research), course }];
    for (const { p, fit } of choices) {
      if (!fit.ok || fitted[cat] === p.id) continue;
      out.push({ id: p.id, machine: buildMachine(base, fitEquipment({ ...fitted, [cat]: p.id }, id, profile.parts.owned).equipped, profile.research), course });
    }
    return out;
  }, [choices, base, fitted, course, cat, id, profile.parts.owned, profile.research]);
  const { results } = useBenches(jobs);
  const now = results.__current;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 truncate text-xs text-zinc-300">
          パーツ交換 <span className="text-zinc-500">・ {machineDisplayName(id)}（レースで使うマシン）</span>
        </div>
        <button onClick={onClose} className="shrink-0 rounded-full bg-white/10 px-3 py-1 text-xs">
          閉じる
        </button>
      </div>
      {active && <div className="rounded-lg bg-sky-500/10 px-3 py-1.5 text-xs text-sky-100">走行中も交換できます。交換したときから新しいパーツで走ります</div>}
      {message && (
        <div className="rounded-lg bg-sky-500/15 px-3 py-1.5 text-xs text-sky-100" onClick={() => setMessage(null)}>
          {message}
        </div>
      )}
      <div className="flex gap-1 overflow-x-auto pb-1">
        {CATEGORIES.map((c) => (
          <button key={c} onClick={() => setCat(c)} className={`shrink-0 rounded-full px-3 py-1 text-xs ${cat === c ? "bg-sky-500 text-black" : "bg-white/10"}`}>
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {choices.map(({ p, fit }) => {
          const on = fitted[cat] === p.id;
          const b = results[p.id];
          return (
            <button
              key={p.id}
              disabled={on || !fit.ok}
              onClick={() => {
                const err = equip(p.id);
                setMessage(err ?? `${p.name} を装着しました`);
              }}
              className={`flex w-28 shrink-0 flex-col items-center gap-1 rounded-xl border p-1.5 text-center ${on ? "border-emerald-400/70 bg-emerald-500/10" : fit.ok ? "border-white/10 bg-white/5" : "border-white/5 bg-white/[0.02] opacity-50"}`}
            >
              {PART_IMAGES.has(p.id) ? (
                <LazyImg src={asset(`/images/parts/${p.id}.webp`)} className="h-14 w-14 rounded-lg" />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-white/5 text-[10px] text-zinc-500">{/none/.test(p.id) ? "なし" : "画像準備中"}</div>
              )}
              <div className="line-clamp-2 text-[10px] leading-tight">{p.name}</div>
              {partTraitLabel(p) && <div className="line-clamp-1 text-[9px] text-sky-200/70">{partTraitLabel(p)}</div>}
              <div className="text-[10px]">
                {on ? (
                  <span className="text-emerald-300">装着中</span>
                ) : !fit.ok ? (
                  <span className="text-rose-300">付けられない</span>
                ) : b && now ? (
                  <span className={b.straightTopSpeed >= now.straightTopSpeed ? "text-emerald-300" : "text-rose-300"}>
                    {b.straightTopSpeed >= now.straightTopSpeed ? "+" : ""}
                    {((b.straightTopSpeed - now.straightTopSpeed) * 3.6).toFixed(1)}km/h
                  </span>
                ) : (
                  <span className="text-zinc-500">計算中…</span>
                )}
              </div>
            </button>
          );
        })}
        <Link href="/shop" className="flex w-24 shrink-0 flex-col items-center justify-center rounded-xl border-2 border-dashed border-white/15 text-[11px] text-zinc-400">
          <span className="text-lg">＋</span>ショップで買う
        </Link>
      </div>
    </div>
  );
}
