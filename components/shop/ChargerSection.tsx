"use client";

import { useGame } from "@/stores/gameStore";
import { activeCharger, CAR_SWAP_S, CHARGERS, PACK_SWAP_S, type ChargerSpec } from "@/game/pit/chargers";
import { machineDisplayName } from "@/game/machines/lineup";
import { machineFor } from "@/game/catalog";
import { asset } from "@/lib/assetPath";
import { PIT_EXIT_SOC } from "@/game/config/sim";

/** Minutes for this charger to bring a pack from empty to the pit-exit charge. */
function pitMinutes(c: ChargerSpec, capacityMah: number) {
  return ((PIT_EXIT_SOC * capacityMah) / 1000 / c.amps) * 60;
}

export default function ChargerSection({ say }: { say: (err: string | null, ok: string) => void }) {
  const { profile, buyCharger, selectCharger, setRelayMachine } = useGame();
  const active = activeCharger(profile.facilities);
  const capacity = machineFor(profile).battery.capacityMah;
  const others = profile.machinesOwned.filter((m) => m !== profile.machineId);
  return (
    <section className="rounded-2xl bg-white/5 p-3">
      <div className="mb-1 text-xs text-zinc-400">ピットの充電台</div>
      <p className="mb-2 text-[11px] leading-relaxed text-zinc-500">
        使えるのは1台だけ（買った充電台はいつでも切り替えられます）。勉強中に電池が切れたとき、自動で充電・積み替え・交代ができるかどうかが変わります。
      </p>
      <div className="space-y-2">
        {CHARGERS.map((c) => {
          const owned = profile.pit.owned.includes(c.id);
          const using = active.id === c.id;
          const needsTwo = c.twin && others.length === 0;
          return (
            <div key={c.id} className={`flex gap-3 rounded-xl p-2 ${using ? "bg-sky-500/15 ring-1 ring-sky-400/50" : "bg-black/25"}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={asset(`/images/chargers/${c.id}.webp`)} alt="" className="h-16 w-16 shrink-0 rounded-lg bg-black/40 object-cover" onError={(e) => ((e.target as HTMLImageElement).style.visibility = "hidden")} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold">{c.name}</div>
                  {using ? (
                    <span className="shrink-0 rounded-lg bg-sky-500/30 px-2 py-1 text-[11px] text-sky-100">使用中</span>
                  ) : owned ? (
                    <button onClick={() => say(selectCharger(c.id), `${c.name} に切り替えました`)} disabled={needsTwo} className="shrink-0 rounded-lg bg-white/15 px-2 py-1 text-[11px] font-semibold disabled:opacity-40">
                      使う
                    </button>
                  ) : (
                    <button onClick={() => say(buyCharger(c.id), `${c.name} を設置しました`)} disabled={profile.wallet.coins < c.price || needsTwo} className="shrink-0 rounded-lg bg-amber-400 px-2 py-1 text-[11px] font-semibold text-black disabled:opacity-40">
                      🪙 {c.price.toLocaleString()}
                    </button>
                  )}
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-zinc-400">{c.description}</div>
                <div className="mt-1 flex flex-wrap gap-1 text-[10px]">
                  <Chip>充電 {c.amps.toFixed(1)}A</Chip>
                  <Chip>同時 {c.slots}本</Chip>
                  {c.spares > 0 && <Chip tone="sky">予備電池 {c.spares}本</Chip>}
                  {c.twin && <Chip tone="sky">2台交代</Chip>}
                  <Chip tone={c.auto ? "ok" : "warn"}>{c.auto ? "勉強中もピット作業" : "休憩まで停止"}</Chip>
                  {c.auto && <Chip>充電で戻るまで 約{Math.round(pitMinutes(c, capacity))}分</Chip>}
                  {c.spares > 0 && <Chip tone="ok">積み替え {PACK_SWAP_S}秒</Chip>}
                  {c.twin && <Chip tone="ok">交代 {CAR_SWAP_S}秒</Chip>}
                  {c.amps / (capacity / 1000) > 1 && <Chip tone="warn">急速充電で電池が少し劣化</Chip>}
                </div>
                {needsTwo && <div className="mt-1 text-[11px] text-amber-300">マシンを2台以上持つと使えます</div>}
                {using && c.spares > 0 && (
                  <div className="mt-1 text-[11px] text-zinc-300">
                    予備電池: {profile.pit.spares.map((s, i) => `${i + 1}本目 ${Math.round(s.soc * 100)}%`).join(" / ")}
                  </div>
                )}
                {using && c.twin && others.length > 0 && (
                  <label className="mt-1 flex items-center gap-2 text-[11px] text-zinc-300">
                    交代するマシン
                    <select
                      value={profile.pit.relayMachineId ?? ""}
                      onChange={(e) => say(setRelayMachine(e.target.value), "交代するマシンを変更しました")}
                      className="min-w-0 flex-1 rounded-md bg-black/50 px-2 py-1 text-[11px]"
                    >
                      {others.map((m) => (
                        <option key={m} value={m}>
                          {machineDisplayName(m)}
                        </option>
                      ))}
                    </select>
                    <span className="shrink-0">{Math.round(profile.pit.relayBattery.soc * 100)}%</span>
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Chip({ children, tone }: { children: React.ReactNode; tone?: "ok" | "warn" | "sky" }) {
  const cls = tone === "ok" ? "bg-emerald-500/15 text-emerald-200" : tone === "warn" ? "bg-amber-500/15 text-amber-200" : tone === "sky" ? "bg-sky-500/15 text-sky-200" : "bg-white/10 text-zinc-300";
  return <span className={`rounded px-1.5 py-0.5 ${cls}`}>{children}</span>;
}
