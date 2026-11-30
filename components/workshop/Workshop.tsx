"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import LoadingScreen from "@/components/ui/LoadingScreen";
import { useGame } from "@/stores/gameStore";
import { CHASSIS_LABEL, LINEUP, lineupEntry, machineDisplayName, machineSpecFor, machineThumbnail, type Chassis } from "@/game/machines/lineup";
import { CUSTOM_MACHINE_PRICE, MOD_LABEL, MOD_LIMITS, MOD_PRICE, NO_MODS } from "@/game/custom/types";
import { totalMass } from "@/game/machines/types";
import { asset } from "@/lib/assetPath";

const SWATCHES = ["#1f4fd8", "#d81f2a", "#f2c200", "#1fa84f", "#ff7a00", "#7a2bd1", "#e9ecef", "#202226", "#00b3c7", "#ff4fa3"];
const MOD_EFFECT = {
  lighten: "−3g／段：加速と最高速が伸びる。軽いほどジャンプで飛ばされやすい",
  lowdown: "重心−0.6mm／段：コーナーが速くなる。バンクや急坂の入口で擦れやすくなる",
  aero: "空気抵抗−0.0002／段：最高速が伸びる。カウルの分 +2g",
} as const;

export default function Workshop() {
  const { hydrated, profile, active, buyMod, setLook, createMachine, selectMachine } = useGame();
  const [target, setTarget] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [newCar, setNewCar] = useState({ name: "マイマシン", baseModel: "machine-001", chassis: "single" as Chassis, maxTireMm: 28 as 26 | 28 | 31, paint: "#1f4fd8" });
  const id = target ?? profile.machineId;
  const mods = { ...NO_MODS, ...(profile.machineMods[id] ?? {}) };
  // recomputed whenever the profile changes (the custom-content index follows the profile)
  const stats = useMemo(() => {
    const m = machineSpecFor(id);
    return { massG: totalMass(m) * 1000, cgMm: m.cgHeight * 1000, drag: m.dragArea * 10000 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, profile]);

  if (!hydrated) return <LoadingScreen label="セーブデータを読み込み中" />;
  const say = (err: string | null, ok: string) => setMessage(err ?? ok);
  const entry = lineupEntry(id);

  return (
    <div className="min-h-[100dvh] bg-[#0a0c11] pb-24 text-zinc-100">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <header className="flex items-center justify-between">
          <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
            ← ホーム
          </Link>
          <div className="text-right">
            <div className="text-xs tracking-widest text-sky-300">WORKSHOP</div>
            <div className="font-mono text-amber-300">🪙 {profile.wallet.coins.toLocaleString()}</div>
          </div>
        </header>
        {message && (
          <div className="rounded-xl bg-white/10 px-3 py-2 text-sm" onClick={() => setMessage(null)}>
            {message}
          </div>
        )}

        <section>
          <div className="mb-2 text-xs text-zinc-400">カスタマイズするマシン</div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {profile.machinesOwned.map((mid) => (
              <button key={mid} onClick={() => setTarget(mid)} className={`w-28 shrink-0 overflow-hidden rounded-xl border text-left ${mid === id ? "border-sky-400" : "border-white/10"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset(machineThumbnail(mid))} alt="" className="h-16 w-full object-cover" style={profile.machineMods[mid]?.paint ? { filter: "saturate(0.6)" } : undefined} />
                <div className="truncate px-1.5 py-1 text-[11px]">
                  {machineDisplayName(mid)}
                  {mid === profile.machineId && " ✓"}
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="rounded-2xl bg-white/5 p-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-lg font-semibold">{machineDisplayName(id)}</div>
              <div className="text-xs text-zinc-400">
                {entry.name}・{CHASSIS_LABEL[entry.chassis]}・タイヤ {entry.maxTireMm}mm まで
              </div>
            </div>
            {id !== profile.machineId && (
              <button disabled={!!active} onClick={() => say(selectMachine(id), `${machineDisplayName(id)} に乗り換えました`)} className="rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-40">
                このマシンを使う
              </button>
            )}
          </div>
          <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-white/5 p-2">
              <div className="text-zinc-500">重さ（電池込み）</div>
              <div className="font-mono">{stats.massG.toFixed(0)} g</div>
            </div>
            <div className="rounded-lg bg-white/5 p-2">
              <div className="text-zinc-500">重心の高さ</div>
              <div className="font-mono">{stats.cgMm.toFixed(1)} mm</div>
            </div>
            <div className="rounded-lg bg-white/5 p-2">
              <div className="text-zinc-500">空気抵抗</div>
              <div className="font-mono">{stats.drag.toFixed(1)}</div>
            </div>
          </div>
        </section>

        <section className="rounded-2xl bg-white/5 p-3">
          <div className="mb-2 text-sm font-semibold">見た目（無料）</div>
          <label className="mb-2 block text-xs text-zinc-400">
            ニックネーム
            <input
              defaultValue={mods.nickname ?? ""}
              key={id}
              maxLength={20}
              onBlur={(e) => say(setLook(id, { nickname: e.target.value }), "名前を変えました")}
              placeholder={entry.name}
              className="mt-1 w-full rounded-lg bg-white/10 px-3 py-1.5 text-sm text-zinc-100"
            />
          </label>
          <div className="text-xs text-zinc-400">塗装の色</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {SWATCHES.map((c) => (
              <button key={c} aria-label={c} onClick={() => say(setLook(id, { paint: c }), "塗装しました")} className={`h-8 w-8 rounded-full border-2 ${mods.paint === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />
            ))}
            <input type="color" value={mods.paint ?? "#1f4fd8"} onChange={(e) => say(setLook(id, { paint: e.target.value }), "塗装しました")} className="h-8 w-10 rounded bg-transparent" aria-label="好きな色" />
            <button onClick={() => say(setLook(id, { paint: null }), "工場出荷の色に戻しました")} className="rounded-lg bg-white/10 px-2 py-1 text-xs">
              元の色
            </button>
          </div>
        </section>

        <section className="rounded-2xl bg-white/5 p-3">
          <div className="mb-2 text-sm font-semibold">ボディ改造</div>
          {(Object.keys(MOD_LIMITS) as (keyof typeof MOD_LIMITS)[]).map((k) => (
            <div key={k} className="mb-3">
              <div className="flex items-center justify-between text-sm">
                <span>{MOD_LABEL[k]}</span>
                <span className="flex items-center gap-1">
                  <button disabled={mods[k] <= 0} onClick={() => say(buyMod(id, k, mods[k] - 1), `${MOD_LABEL[k]} を1段戻しました`)} className="h-7 w-7 rounded bg-white/10 disabled:opacity-30">
                    −
                  </button>
                  <span className="w-12 text-center font-mono">
                    {mods[k]}/{MOD_LIMITS[k]}
                  </span>
                  <button disabled={mods[k] >= MOD_LIMITS[k]} onClick={() => say(buyMod(id, k, mods[k] + 1), `${MOD_LABEL[k]} を1段上げました（−${MOD_PRICE[k]}コイン）`)} className="h-7 rounded bg-amber-400 px-2 text-xs font-semibold text-black disabled:opacity-30">
                    ＋ 🪙{MOD_PRICE[k]}
                  </button>
                </span>
              </div>
              <div className="text-[11px] text-zinc-400">{MOD_EFFECT[k]}</div>
            </div>
          ))}
          <div className="text-[11px] text-zinc-500">段を下げるのは無料（元に戻すだけ）。走行中のマシンは改造できません。</div>
        </section>

        <section className="rounded-2xl border border-sky-500/30 bg-[#0f1726] p-3">
          <div className="mb-2 text-sm font-semibold">自作カーをつくる（🪙{CUSTOM_MACHINE_PRICE.toLocaleString()}）</div>
          <label className="mb-2 block text-xs text-zinc-400">
            名前
            <input value={newCar.name} maxLength={20} onChange={(e) => setNewCar({ ...newCar, name: e.target.value })} className="mt-1 w-full rounded-lg bg-white/10 px-3 py-1.5 text-sm text-zinc-100" />
          </label>
          <div className="text-xs text-zinc-400">ボディの形</div>
          <div className="mt-1 grid grid-cols-4 gap-1.5">
            {LINEUP.map((m) => (
              <button key={m.id} onClick={() => setNewCar({ ...newCar, baseModel: m.id })} className={`overflow-hidden rounded-lg border ${newCar.baseModel === m.id ? "border-sky-400" : "border-white/10"}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset(machineThumbnail(m.id))} alt={m.name} className="h-12 w-full object-cover" loading="lazy" />
              </button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            <div>
              <div className="text-zinc-400">シャーシ</div>
              <div className="mt-1 flex gap-1">
                {(["single", "double"] as Chassis[]).map((c) => (
                  <button key={c} onClick={() => setNewCar({ ...newCar, chassis: c })} className={`flex-1 rounded-lg py-1.5 ${newCar.chassis === c ? "bg-sky-500 text-black" : "bg-white/10"}`}>
                    {CHASSIS_LABEL[c]}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-zinc-400">タイヤの余裕（ボディの高さ）</div>
              <div className="mt-1 flex gap-1">
                {([26, 28, 31] as const).map((d) => (
                  <button key={d} onClick={() => setNewCar({ ...newCar, maxTireMm: d })} className={`flex-1 rounded-lg py-1.5 ${newCar.maxTireMm === d ? "bg-sky-500 text-black" : "bg-white/10"}`}>
                    {d}mm
                  </button>
                ))}
              </div>
            </div>
          </div>
          <div className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
            塗装
            {SWATCHES.slice(0, 6).map((c) => (
              <button key={c} aria-label={c} onClick={() => setNewCar({ ...newCar, paint: c })} className={`h-6 w-6 rounded-full border-2 ${newCar.paint === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />
            ))}
          </div>
          <div className="mt-2 text-[11px] text-zinc-500">両軸シャーシは駆動の損失が少ない（両軸用モーター・ギアが必要）。31mm 対応のボディは少し重く重心が高い、26mm 対応は軽く低い。</div>
          <button
            disabled={profile.wallet.coins < CUSTOM_MACHINE_PRICE}
            onClick={() => {
              const err = createMachine(newCar);
              if (err) return setMessage(err);
              const car = useGame.getState().profile.customMachines.at(-1);
              if (car) setTarget(car.id);
              setMessage(`「${newCar.name}」を作りました！ 上の一覧から選んで改造・乗り換えできます`);
            }}
            className="mt-3 w-full rounded-xl bg-emerald-400 py-2.5 font-semibold text-black disabled:opacity-40"
          >
            つくる
          </button>
        </section>
      </div>
    </div>
  );
}
