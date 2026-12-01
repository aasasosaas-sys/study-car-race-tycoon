"use client";

import LoadingScreen from "@/components/ui/LoadingScreen";
import ChargerSection from "@/components/shop/ChargerSection";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useGame } from "@/stores/gameStore";
import { getCourse, getMachine } from "@/game/catalog";
import { buildMachine } from "@/game/parts/build";
import LazyImg from "@/components/ui/LazyImg";
import { useBenches, type BenchJob } from "@/components/ui/useBenches";
import { CATEGORY_LABEL, PARTS, type Part, type PartCategory } from "@/game/parts/catalog";
import { BOX_LABEL, type BoxId, type BoxReward } from "@/game/economy/boxes";
import BoxOpening, { BOX_IMAGE } from "@/components/shop/BoxOpening";
import { LINEUP, machineSpecFor, machineThumbnail } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";
import { previewMachineSound } from "@/audio/preview";
import { fitEquipment, partFits } from "@/game/parts/compat";
import { CHASSIS_LABEL, lineupEntry } from "@/game/machines/lineup";
import { PART_IMAGES } from "@/game/parts/partImages";
import { useSoundSettings } from "@/audio/useSoundSettings";

const CATEGORIES = Object.keys(CATEGORY_LABEL) as PartCategory[];
const RARITY_STYLE: Record<Part["rarity"], string> = {
  common: "border-white/10",
  rare: "border-sky-400/50",
  epic: "border-fuchsia-400/60",
};

function fmtDelta(v: number, digits = 2, unit = "", higherIsBetter = true) {
  if (Math.abs(v) < 10 ** -digits / 2) return null;
  const good = higherIsBetter ? v > 0 : v < 0;
  return <span className={good ? "text-emerald-300" : "text-rose-300"}>{`${v > 0 ? "+" : ""}${v.toFixed(digits)}${unit}`}</span>;
}

export default function ShopScreen() {
  const { hydrated, profile, active, buy, equip, openBox, buyMachine, selectMachine } = useGame();
  const [cat, setCat] = useState<PartCategory | "machine" | "charger">("machine");
  const [message, setMessage] = useState<string | null>(null);
  const [opening, setOpening] = useState<{ box: BoxId; reward: BoxReward; label: string } | null>(null);
  useSoundSettings();
  const course = useMemo(() => getCourse(profile.courseId), [profile.courseId]);
  const base = useMemo(() => getMachine(profile.machineId), [profile.machineId]);
  const entry = lineupEntry(profile.machineId);
  const fitted = useMemo(() => fitEquipment(profile.parts.equipped, profile.machineId, profile.parts.owned).equipped, [profile.parts.equipped, profile.parts.owned, profile.machineId]);
  // only the open tab is tested, a few machines at a time after the list is shown (see useBenches)
  const jobs = useMemo(() => {
    const out: BenchJob[] = [{ id: "__current", machine: buildMachine(base, fitted, profile.research), course }];
    if (cat === "machine") {
      for (const m of LINEUP) out.push({ id: m.id, machine: buildMachine(machineSpecFor(m.id), fitEquipment(profile.parts.equipped, m.id, profile.parts.owned).equipped, profile.research), course });
    } else if (cat !== "charger") {
      for (const p of PARTS) {
        if (p.category !== cat || !partFits(p, entry, fitted).ok) continue;
        out.push({ id: p.id, machine: buildMachine(base, fitEquipment({ ...fitted, [cat]: p.id }, profile.machineId, { ...profile.parts.owned, [p.id]: 1 }).equipped, profile.research), course });
      }
    }
    return out;
  }, [cat, base, fitted, course, entry, profile.parts.equipped, profile.parts.owned, profile.machineId, profile.research]);
  const { results: benches, pending } = useBenches(jobs);
  const current = benches.__current;

  if (!hydrated) return <LoadingScreen label="セーブデータを読み込み中" />;

  const say = (err: string | null, ok: string) => setMessage(err ?? ok);
  const boxes = (Object.keys(BOX_LABEL) as BoxId[]).filter((b) => (profile.inventory[b] ?? 0) > 0);
  const open = (b: BoxId) => {
    const r = openBox(b);
    if (r.error || !r.reward) setMessage(r.error ?? null);
    else setOpening({ box: b, reward: r.reward, label: r.label ?? "" });
  };

  return (
    <div className="min-h-screen-tab bg-[#0a0c11] pb-24 text-zinc-100">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <header className="flex items-center justify-between">
          <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
            ← ホーム
          </Link>
          <div className="text-right">
            <div className="text-xs text-zinc-400">所持コイン</div>
            <div className="font-mono text-xl font-semibold text-amber-300">{profile.wallet.coins.toLocaleString()}</div>
          </div>
        </header>

        {/* boxes first: tap one to open it (with the opening show) */}
        {boxes.length > 0 && (
          <section className="rounded-2xl border border-fuchsia-400/30 bg-gradient-to-br from-fuchsia-500/15 to-[#0c0f16] p-3">
            <div className="mb-2 text-xs font-semibold tracking-widest text-fuchsia-200">持ち物の箱 — タップで開ける</div>
            <div className="grid grid-cols-3 gap-2">
              {boxes.map((b) => (
                <button key={b} onClick={() => open(b)} className="flex flex-col items-center gap-1 rounded-xl bg-black/30 p-2 transition active:scale-95">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={asset(BOX_IMAGE[b])} alt="" className="h-20 w-20 object-contain [mask-image:radial-gradient(circle,black_55%,transparent_72%)] sm:h-24 sm:w-24" onError={(e) => (e.currentTarget.style.visibility = "hidden")} />
                  <div className="text-xs font-semibold">{BOX_LABEL[b]}</div>
                  <div className="rounded-full bg-fuchsia-500 px-2 py-0.5 text-[10px] font-bold text-black">×{profile.inventory[b]} 開ける</div>
                </button>
              ))}
            </div>
          </section>
        )}


        <section className="rounded-2xl bg-gradient-to-br from-[#121a2b] to-[#0c0f16] p-4">
          <div className="text-xs tracking-widest text-sky-300">CURRENT SETUP</div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            <Metric label="最高速度" value={current ? `${(current.topSpeed * 3.6).toFixed(1)} km/h` : "計算中…"} />
            <Metric label="ベストラップ" value={!current ? "計算中…" : current.bestLapS ? `${current.bestLapS.toFixed(2)} 秒` : "完走できず"} />
            <Metric label="電池の持ち" value={current ? `約 ${Math.round(current.batteryMinutes)} 分` : "計算中…"} />
            <Metric label="飛び出し" value={!current ? "計算中…" : current.cornerRisk > 1 ? "飛び出す！" : current.cornerRisk > 0.95 ? "ギリギリ" : "安定"} warn={!!current && current.cornerRisk > 0.95} />
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {CATEGORIES.map((c) => {
              const part = PARTS.find((x) => x.id === fitted[c]);
              return (
                <button key={c} onClick={() => setCat(c)} className={`flex flex-col items-center gap-1 rounded-xl p-1.5 text-center ${cat === c ? "bg-sky-500/25" : "bg-white/5"}`}>
                  {part && PART_IMAGES.has(part.id) ? (
                    <LazyImg src={asset(`/images/parts/${part.id}.webp`)} className="h-14 w-14 rounded-lg" />
                  ) : (
                    <div className="flex h-14 w-14 items-center justify-center rounded-lg bg-white/5 text-[10px] text-zinc-500">{part?.price === 0 && /none/.test(part.id) ? "なし" : "画像準備中"}</div>
                  )}
                  <div className="text-[10px] text-sky-300">{CATEGORY_LABEL[c]}</div>
                  <div className="line-clamp-2 text-[10px] leading-tight text-zinc-300">{part?.name ?? "-"}</div>
                </button>
              );
            })}
          </div>
          <div className="mt-2 text-[11px] text-zinc-500">
            {entry.name}（{CHASSIS_LABEL[entry.chassis]}・タイヤ {entry.maxTireMm}mm まで）／数値は「{course.name}」で3分間試走した結果（シミュレーション）
          </div>
        </section>

        {message && (
          <div className="rounded-xl bg-sky-500/15 px-3 py-2 text-sm text-sky-100" onClick={() => setMessage(null)}>
            {message}
          </div>
        )}
        {active && <div className="rounded-xl bg-amber-500/15 px-3 py-2 text-sm text-amber-100">走行中のため、購入はできますが交換は勉強の終了後になります。</div>}

        <nav className="flex gap-1 overflow-x-auto">
          <button onClick={() => setCat("machine")} className={`shrink-0 rounded-full px-4 py-1.5 text-sm ${cat === "machine" ? "bg-sky-500 text-black" : "bg-white/10"}`}>
            マシン
          </button>
          {CATEGORIES.map((c) => (
            <button key={c} onClick={() => setCat(c)} className={`shrink-0 rounded-full px-4 py-1.5 text-sm ${cat === c ? "bg-sky-500 text-black" : "bg-white/10"}`}>
              {CATEGORY_LABEL[c]}
            </button>
          ))}
          <button onClick={() => setCat("charger")} className={`shrink-0 rounded-full px-4 py-1.5 text-sm ${cat === "charger" ? "bg-sky-500 text-black" : "bg-white/10"}`}>
            充電台
          </button>
        </nav>
        {pending && cat !== "charger" && <div className="-mt-2 text-[11px] text-zinc-500">性能を計算中…（わかったものから表示します）</div>}

        {cat === "machine" && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {LINEUP.map((m) => {
              const owned = profile.machinesOwned.includes(m.id);
              const selected = profile.machineId === m.id;
              const b = benches[m.id];
              return (
                <div key={m.id} className={`overflow-hidden rounded-2xl border bg-white/[0.03] ${selected ? "border-emerald-400/60" : "border-white/10"}`}>
                  <LazyImg src={asset(machineThumbnail(m.id))} alt={m.name} className="h-32 w-full" />
                  <div className="p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-semibold">{m.name}</div>
                        <div className="text-xs text-zinc-400">{m.tagline}</div>
                        <div className="text-[11px] text-sky-300">
                          {CHASSIS_LABEL[m.chassis]}・タイヤ {m.maxTireMm}mm まで
                        </div>
                      </div>
                      {selected ? (
                        <span className="shrink-0 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-200">使用中</span>
                      ) : owned ? (
                        <button onClick={() => say(selectMachine(m.id), `${m.name} に乗り換えました`)} className="shrink-0 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-black">
                          使う
                        </button>
                      ) : (
                        <button onClick={() => say(buyMachine(m.id), `${m.name} を購入しました`)} disabled={profile.wallet.coins < m.price} className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-40">
                          🪙 {m.price.toLocaleString()}
                        </button>
                      )}
                    </div>
                    {b && (
                      <div className="mt-2 flex flex-wrap gap-x-3 text-[11px] text-zinc-400">
                        <span>最高速 {(b.topSpeed * 3.6).toFixed(1)}km/h</span>
                        <span>ラップ {b.bestLapS ? `${b.bestLapS.toFixed(2)}秒` : "完走できず"}</span>
                        <span>電池 {Math.round(b.batteryMinutes)}分</span>
                        <span>{Math.round(b.massG)}g</span>
                        {b.cornerRisk > 1 && <span className="text-rose-300">飛び出す</span>}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-col gap-2">
          {cat !== "machine" && cat !== "charger" && PARTS.filter((p) => p.category === cat)
            .map((p) => ({ p, fit: partFits(p, entry, fitted) }))
            .sort((a, b) => Number(b.fit.ok) - Number(a.fit.ok))
            .map(({ p, fit }) => {
            const owned = (profile.parts.owned[p.id] ?? 0) > 0;
            const equipped = fitted[p.category] === p.id;
            const b = benches[p.id];
            return (
              <div key={p.id} className={`rounded-2xl border bg-white/[0.03] p-3 ${RARITY_STYLE[p.rarity]} ${fit.ok ? "" : "opacity-60"}`}>
                <div className="flex items-start justify-between gap-2">
                  {PART_IMAGES.has(p.id) ? (
                    <LazyImg src={asset(`/images/parts/${p.id}.webp`)} className="h-20 w-20 shrink-0 rounded-xl" />
                  ) : (
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-white/5 text-[10px] text-zinc-500">画像準備中</div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">
                      {p.name} {p.rarity !== "common" && <span className="ml-1 text-[10px] uppercase text-sky-300">{p.rarity}</span>}
                    </div>
                    <div className="text-xs text-zinc-400">{p.description}</div>
                    {!fit.ok && <div className="mt-0.5 text-[11px] text-rose-300">🚫 {fit.reason}</div>}
                    {fit.ok && p.category !== "battery" && (
                      <button
                        onClick={() => {
                          const eq = { ...profile.parts.equipped, [p.category]: p.id };
                          previewMachineSound(buildMachine(base, eq), eq, b?.topSpeed ?? current?.topSpeed ?? 3);
                        }}
                        className="mt-1 rounded-md bg-white/10 px-2 py-0.5 text-[11px]"
                      >
                        🔊 音を聞く
                      </button>
                    )}
                  </div>
                  {equipped ? (
                    <span className="shrink-0 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-200">装着中</span>
                  ) : owned ? (
                    <button
                      disabled={!fit.ok}
                      onClick={() => say(equip(p.id), `${p.name} を装着しました`)}
                      className="shrink-0 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-black disabled:bg-white/10 disabled:text-zinc-400"
                    >
                      {fit.ok ? "装着する" : "付けられない"}
                    </button>
                  ) : (
                    <button
                      onClick={() => say(buy(p.id), `${p.name} を購入しました`)}
                      disabled={profile.wallet.coins < p.price}
                      className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-40"
                    >
                      🪙 {p.price.toLocaleString()}
                    </button>
                  )}
                </div>
                {!b && !equipped && fit.ok && <div className="mt-2 text-[11px] text-zinc-600">性能を計算中…</div>}
                {b && current && !equipped && (
                  <div className="mt-2 flex flex-wrap gap-x-3 text-[11px] text-zinc-400">
                    <span>最高速 {fmtDelta((b.topSpeed - current.topSpeed) * 3.6, 1, "km/h") ?? "±0"}</span>
                    <span>ラップ {b.bestLapS && current.bestLapS ? fmtDelta(b.bestLapS - current.bestLapS, 2, "秒", false) ?? "±0" : b.bestLapS ? "完走可" : <span className="text-rose-300">完走できず</span>}</span>
                    <span>電池 {fmtDelta(b.batteryMinutes - current.batteryMinutes, 0, "分") ?? "±0"}</span>
                    {b.cornerRisk > 1 && <span className="text-rose-300">飛び出す</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {cat === "charger" && <ChargerSection say={say} />}
      </div>
      {opening && (
        <BoxOpening
          key={`${opening.box}-${profile.rngCounter}`}
          box={opening.box}
          reward={opening.reward}
          label={opening.label}
          remaining={profile.inventory[opening.box] ?? 0}
          onAgain={() => open(opening.box)}
          onClose={() => {
            setMessage(`${BOX_LABEL[opening.box]}を開けた！ → ${opening.label}`);
            setOpening(null);
          }}
        />
      )}
    </div>
  );
}

function Metric({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <div className="rounded-xl bg-black/30 px-3 py-2">
      <div className="text-[11px] text-zinc-400">{label}</div>
      <div className={`font-mono font-semibold ${warn ? "text-amber-300" : ""}`}>{value}</div>
    </div>
  );
}
