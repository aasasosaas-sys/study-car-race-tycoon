"use client";

/** Research lab (spend research points on permanent know-how) and the medal exchange. */
import Link from "next/link";
import { useMemo, useState } from "react";
import LoadingScreen from "@/components/ui/LoadingScreen";
import LazyImg from "@/components/ui/LazyImg";
import { useBenches } from "@/components/ui/useBenches";
import { useGame } from "@/stores/gameStore";
import { getCourse, getMachine } from "@/game/catalog";
import { buildMachine } from "@/game/parts/build";
import { fitEquipment } from "@/game/parts/compat";
import { BRANCH_LABEL, LEVEL_RESEARCH, RESEARCH, researchLevel, researchState, type LevelResearch, type ResearchBranch, type ResearchNode } from "@/game/research/tree";
import { MEDAL_ITEMS, machineMedalPrice } from "@/game/shop/medals";
import { LINEUP, machineThumbnail } from "@/game/machines/lineup";
import { asset } from "@/lib/assetPath";

const BRANCHES = Object.keys(BRANCH_LABEL) as ResearchBranch[];
const BRANCH_COLOR: Record<ResearchBranch, string> = {
  motor: "text-sky-300",
  drive: "text-amber-300",
  battery: "text-emerald-300",
  chassis: "text-fuchsia-300",
  aero: "text-cyan-300",
  team: "text-lime-300",
  master: "text-rose-300",
};

export default function ResearchScreen() {
  const { hydrated, profile, active, research, exchangeMedals, exchangeMachine } = useGame();
  const [tab, setTab] = useState<"research" | "medals">("research");
  const [pick, setPick] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const done = useMemo(() => profile.research ?? [], [profile.research]);
  const points = profile.wallet.researchTenths / 10;
  const node = RESEARCH.find((r) => r.id === pick) ?? null;
  const levelNode = LEVEL_RESEARCH.find((r) => r.id === pick) ?? null;
  const doneCount = RESEARCH.filter((r) => done.includes(r.id)).length;

  // before / after test run of the current machine for the picked research
  const course = useMemo(() => getCourse(profile.courseId), [profile.courseId]);
  const jobs = useMemo(() => {
    const id = levelNode?.team ? null : (levelNode?.id ?? (node && !node.team && !done.includes(node.id) ? node.id : null));
    if (!id) return [];
    const base = getMachine(profile.machineId);
    const eq = fitEquipment(profile.parts.equipped, profile.machineId, profile.parts.owned).equipped;
    return [
      { id: "before", machine: buildMachine(base, eq, done), course },
      { id: "after", machine: buildMachine(base, eq, [...done, id]), course },
    ];
  }, [node, levelNode, done, profile.machineId, profile.parts.equipped, profile.parts.owned, course]);
  const { results } = useBenches(jobs);

  if (!hydrated) return <LoadingScreen label="セーブデータを読み込み中" />;

  return (
    <div className="min-h-screen-tab bg-[#0a0c11] pb-24 text-zinc-100">
      <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
        <header className="flex items-center justify-between">
          <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
            ← ホーム
          </Link>
          <div className="flex gap-4 text-right">
            <div>
              <div className="text-xs text-zinc-400">研究ポイント</div>
              <div className="font-mono text-xl font-semibold text-sky-300">{points.toFixed(1)}</div>
            </div>
            <div>
              <div className="text-xs text-zinc-400">メダル</div>
              <div className="font-mono text-xl font-semibold text-fuchsia-300">{profile.wallet.medals}</div>
            </div>
          </div>
        </header>

        <nav className="flex gap-1">
          <button onClick={() => setTab("research")} className={`rounded-full px-4 py-1.5 text-sm ${tab === "research" ? "bg-sky-500 text-black" : "bg-white/10"}`}>
            研究所
          </button>
          <button onClick={() => setTab("medals")} className={`rounded-full px-4 py-1.5 text-sm ${tab === "medals" ? "bg-fuchsia-400 text-black" : "bg-white/10"}`}>
            メダル交換所
          </button>
        </nav>

        {message && (
          <div className="rounded-xl bg-sky-500/15 px-3 py-2 text-sm text-sky-100" onClick={() => setMessage(null)}>
            {message}
          </div>
        )}

        {tab === "research" && (
          <>
            <p className="text-xs text-zinc-400">
              研究ポイントは勉強1分で0.1（1時間で6）たまります。研究の効果はずっと続き、どのマシンにも効きます。
              研究済み {doneCount} / {RESEARCH.length}
            </p>
            {active && <div className="rounded-xl bg-sky-500/10 px-3 py-2 text-xs text-sky-100">勉強中でも研究できます。いま走っているレースには効かず、次に勉強を始めたときから効果が出ます。</div>}
            {BRANCHES.map((b) => (
              <section key={b} className="rounded-2xl bg-white/[0.03] p-3">
                <div className={`mb-2 text-xs font-semibold tracking-widest ${BRANCH_COLOR[b]}`}>{BRANCH_LABEL[b]}</div>
                {/* grid (not a sideways scroll) so every step is visible on a phone */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {RESEARCH.filter((r) => r.branch === b).map((r, i) => (
                    <NodeCard key={r.id} r={r} image={r.image ?? r.id} step={i + 1} state={researchState(r, done)} picked={pick === r.id} affordable={points >= r.cost} onPick={() => setPick(pick === r.id ? null : r.id)} />
                  ))}
                </div>
                {node?.branch === b && (
                  <div className="mt-2 rounded-xl bg-black/40 p-3 text-sm">
                    <div className="font-semibold">{node.name}</div>
                    <div className="text-xs text-zinc-300">{node.effect}</div>
                    {node.requires.length > 0 && (
                      <div className="mt-1 text-[11px] text-zinc-500">必要な研究: {node.requires.map((x) => RESEARCH.find((r) => r.id === x)?.name).join("・")}</div>
                    )}
                    {!done.includes(node.id) && !node.team && (
                      <div className="mt-2 text-[11px] text-zinc-400">
                        {results.before && results.after ? (
                          <span>
                            いまのマシン: 最高速 {(results.before.straightTopSpeed * 3.6).toFixed(1)} → <b className={tone(results.after.straightTopSpeed - results.before.straightTopSpeed)}>{(results.after.straightTopSpeed * 3.6).toFixed(1)} km/h</b>
                            {" "}／ 加速 {results.before.accel.toFixed(1)} → <b className={tone(results.after.accel - results.before.accel)}>{results.after.accel.toFixed(1)} m/s²</b>
                            {" "}／ 電池 {Math.round(results.before.batteryMinutes)} → <b className={tone(results.after.batteryMinutes - results.before.batteryMinutes)}>{Math.round(results.after.batteryMinutes)} 分</b>
                          </span>
                        ) : (
                          "効果を試走で計算中…"
                        )}
                      </div>
                    )}
                    <div className="mt-2 flex justify-end">
                      {done.includes(node.id) ? (
                        <span className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-200">研究済み</span>
                      ) : (
                        <button
                          disabled={researchState(node, done) !== "available" || points < node.cost}
                          onClick={() => setMessage(research(node.id) ?? `「${node.name}」の研究が完了しました`)}
                          className="rounded-lg bg-sky-500 px-4 py-1.5 text-sm font-semibold text-black disabled:bg-white/10 disabled:text-zinc-400"
                        >
                          研究する（{node.cost} pt）
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </section>
            ))}
            <section className="rounded-2xl bg-white/[0.03] p-3">
              <div className="mb-1 text-xs font-semibold tracking-widest text-orange-300">極める（くり返し研究）</div>
              <p className="mb-2 text-[11px] text-zinc-400">何回でも研究できます。1回ごとの効果は小さく、レベルが上がるほど必要なポイントが増えます。</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {LEVEL_RESEARCH.map((r) => (
                  <LevelCard key={r.id} r={r} level={researchLevel(done, r.id)} picked={pick === r.id} affordable={points >= r.cost(researchLevel(done, r.id))} onPick={() => setPick(pick === r.id ? null : r.id)} />
                ))}
              </div>
              {levelNode && (() => {
                const lv = researchLevel(done, levelNode.id);
                const max = lv >= levelNode.maxLevel;
                const cost = levelNode.cost(lv);
                return (
                  <div className="mt-2 rounded-xl bg-black/40 p-3 text-sm">
                    <div className="font-semibold">
                      {levelNode.name} <span className="text-xs text-orange-300">Lv {lv} / {levelNode.maxLevel}</span>
                    </div>
                    <div className="text-xs text-zinc-300">{levelNode.effect}</div>
                    {!max && !levelNode.team && (
                      <div className="mt-2 text-[11px] text-zinc-400">
                        {results.before && results.after ? (
                          <span>
                            次のレベル: 最高速 {(results.before.straightTopSpeed * 3.6).toFixed(1)} → <b className={tone(results.after.straightTopSpeed - results.before.straightTopSpeed)}>{(results.after.straightTopSpeed * 3.6).toFixed(1)} km/h</b>
                            {" "}／ 加速 {results.before.accel.toFixed(1)} → <b className={tone(results.after.accel - results.before.accel)}>{results.after.accel.toFixed(1)} m/s²</b>
                            {" "}／ 電池 {Math.round(results.before.batteryMinutes)} → <b className={tone(results.after.batteryMinutes - results.before.batteryMinutes)}>{Math.round(results.after.batteryMinutes)} 分</b>
                          </span>
                        ) : (
                          "効果を試走で計算中…"
                        )}
                      </div>
                    )}
                    <div className="mt-2 flex justify-end">
                      {max ? (
                        <span className="rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs text-emerald-200">最大レベル</span>
                      ) : (
                        <button
                          disabled={points < cost}
                          onClick={() => setMessage(research(levelNode.id) ?? `「${levelNode.name}」が Lv ${lv + 1} になりました`)}
                          className="rounded-lg bg-orange-400 px-4 py-1.5 text-sm font-semibold text-black disabled:bg-white/10 disabled:text-zinc-400"
                        >
                          Lv {lv + 1} にする（{cost} pt）
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </section>
          </>
        )}

        {tab === "medals" && (
          <>
            <p className="text-xs text-zinc-400">メダルは「1日60分勉強」の達成でもらえます。</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {MEDAL_ITEMS.map((it) => (
                <div key={it.id} className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                  <div>
                    <div className="font-semibold">{it.name}</div>
                    <div className="text-xs text-zinc-400">{it.description}</div>
                  </div>
                  <button
                    disabled={profile.wallet.medals < it.medals}
                    onClick={() => {
                      const r = exchangeMedals(it.id);
                      setMessage(r.error ?? r.label ?? null);
                    }}
                    className="shrink-0 rounded-lg bg-fuchsia-400 px-3 py-1.5 text-xs font-semibold text-black disabled:opacity-40"
                  >
                    🏅 {it.medals}
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-2 text-xs text-zinc-400">マシンと交換（コインの代わりにメダルで。3,000コインごとにメダル1枚）</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {LINEUP.filter((m) => machineMedalPrice(m.id) !== null && !profile.machinesOwned.includes(m.id)).map((m) => {
                const price = machineMedalPrice(m.id)!;
                return (
                  <div key={m.id} className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
                    <LazyImg src={asset(machineThumbnail(m.id))} alt={m.name} className="h-20 w-full" />
                    <div className="flex items-center justify-between gap-1 p-2">
                      <div className="min-w-0 truncate text-xs font-semibold">{m.name}</div>
                      <button
                        disabled={profile.wallet.medals < price}
                        onClick={() => {
                          const r = exchangeMachine(m.id);
                          setMessage(r.error ?? r.label ?? null);
                        }}
                        className="shrink-0 rounded-lg bg-fuchsia-400 px-2 py-1 text-[11px] font-semibold text-black disabled:opacity-40"
                      >
                        🏅 {price}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** green when better, red when worse (e.g. more torque draws more current → slightly shorter battery) */
const tone = (gain: number) => (gain > 1e-6 ? "text-emerald-300" : gain < -1e-6 ? "text-rose-300" : "text-zinc-200");

function LevelCard({ r, level, picked, affordable, onPick }: { r: LevelResearch; level: number; picked: boolean; affordable: boolean; onPick: () => void }) {
  const max = level >= r.maxLevel;
  return (
    <button onClick={onPick} className={`overflow-hidden rounded-xl border text-left ${max ? "border-emerald-400/60 bg-emerald-500/10" : affordable ? "border-orange-400/70 bg-orange-500/10" : "border-white/20 bg-white/5"} ${picked ? "ring-2 ring-orange-300" : ""}`}>
      <div className="relative">
        <LazyImg src={asset(`/images/research/${r.image}.webp`)} className="aspect-square w-full" />
        <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] text-orange-200">Lv {level} / {r.maxLevel}</span>
      </div>
      <div className="p-2">
        <div className="text-sm font-semibold leading-tight">{r.name}</div>
        <div className={`mt-0.5 text-[11px] ${max ? "text-emerald-300" : "text-orange-300"}`}>{max ? "最大レベル" : `次 ${r.cost(level)} pt`}</div>
      </div>
    </button>
  );
}

function NodeCard({ r, image, step, state, picked, affordable, onPick }: { r: ResearchNode; image: string; step: number; state: "done" | "available" | "locked"; picked: boolean; affordable: boolean; onPick: () => void }) {
  const style =
    state === "done"
      ? "border-emerald-400/60 bg-emerald-500/10"
      : state === "available"
        ? affordable
          ? "border-sky-400/70 bg-sky-500/10"
          : "border-white/20 bg-white/5"
        : "border-white/5 bg-white/[0.02]";
  return (
    <button onClick={onPick} className={`overflow-hidden rounded-xl border text-left ${style} ${picked ? "ring-2 ring-sky-300" : ""}`}>
      <div className="relative">
        <LazyImg src={asset(`/images/research/${image}.webp`)} className={`aspect-square w-full ${state === "locked" ? "opacity-35 grayscale" : ""}`} />
        <span className="absolute left-1.5 top-1.5 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] text-zinc-200">STEP {step}</span>
        {state === "done" && <span className="absolute right-1.5 top-1.5 rounded-md bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-black">✓ 研究済み</span>}
        {state === "locked" && <span className="absolute inset-0 flex items-center justify-center text-2xl">🔒</span>}
      </div>
      <div className="p-2">
        <div className="text-sm font-semibold leading-tight">{r.name}</div>
        <div className={`mt-0.5 text-[11px] ${state === "done" ? "text-emerald-300" : "text-sky-300"}`}>{state === "done" ? "効果が出ています" : `${r.cost} pt`}</div>
      </div>
    </button>
  );
}
