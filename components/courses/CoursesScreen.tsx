"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import LoadingScreen from "@/components/ui/LoadingScreen";
import { useGame } from "@/stores/gameStore";
import { COURSES } from "@/game/circuits/catalog";
import { customCourseList } from "@/game/custom/registry";
import type { Course } from "@/game/circuits/course";
import { courseGeometry } from "@/game/circuits/geometry";
import { isCourseUnlocked, msUntilUnlock } from "@/game/circuits/unlock";
import { machineFor } from "@/game/catalog";
import { useBenches } from "@/components/ui/useBenches";
import { cleanRatio, difficultyStars, prizeMultiplier } from "@/game/economy/coursePrize";

const FEATURE_LABEL: Record<string, string> = {
  bank: "20°バンク",
  wave: "ウェーブ",
  washboard: "ウォッシュボード",
  jump: "ジャンプ",
  lanechange: "立体レーンチェンジ",
  slope: "坂",
  chicane: "シケイン",
  bigbank: "45°バンク",
  reverse: "逆バンク",
  coil: "360°コイル",
  rolling: "ローリングライズ/フォール",
  bumps: "3連こぶ（ブルン）",
  gap: "すき間ジャンプ",
  rocking: "ロッキングストレート",
  digital: "デジタルカーブ",
  steep: "急坂（20°以上）",
  wall: "40°の壁登り",
  plunge: "急降下→直後コーナー",
  spiral4: "4層らせんタワー",
};

function features(c: Course): string[] {
  const f = new Set<string>();
  c.segments.forEach((s, i) => {
    if (s.kind === "corner" && s.bankDeg && s.bankDeg > 0) f.add(s.bankDeg >= 40 ? "bigbank" : "bank");
    if (s.kind === "corner" && s.bankDeg && s.bankDeg < 0) f.add("reverse");
    if (s.kind === "corner" && Math.abs(s.angleDeg) === 360) f.add(c.segments.filter((x) => x.kind === "corner" && Math.abs(x.angleDeg) === 360).length >= 4 ? "spiral4" : "coil");
    else if (s.kind === "corner" && s.riseM) f.add("rolling");
    if (s.kind === "corner" && s.digital) f.add("digital");
    if (s.kind === "straight" && s.rocking) f.add("rocking");
    if (s.kind === "bumps") f.add("bumps");
    if (s.kind === "jump" && s.gap) f.add("gap");
    if (s.kind === "slope" && s.gradeDeg >= 35) f.add("wall");
    else if (s.kind === "slope" && Math.abs(s.gradeDeg) >= 20) f.add("steep");
    if (s.kind === "slope" && s.gradeDeg <= -30 && c.segments[i + 1]?.kind === "corner") f.add("plunge");
    if (s.kind === "wave") f.add(s.style === "washboard" ? "washboard" : "wave");
    if (s.kind === "jump" && !s.gap) f.add("jump");
    if (s.kind === "lanechange") f.add("lanechange");
    if (s.kind === "slope") f.add("slope");
    const next = c.segments[i + 1];
    if (s.kind === "corner" && next?.kind === "corner" && Math.sign(s.angleDeg) !== Math.sign(next.angleDeg)) f.add("chicane");
  });
  return [...f];
}

/** Plan view of the course; raised parts drawn brighter, the start line in white. */
function CourseMap({ course }: { course: Course }) {
  const { path, raised, view, start } = useMemo(() => {
    const g = courseGeometry(course);
    const n = 400;
    const pts = Array.from({ length: n + 1 }, (_, i) => g.poseAt((i / n) * g.lapLength));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => -p.y);
    const pad = 0.25;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    const w = Math.max(...xs) - minX + pad;
    const h = Math.max(...ys) - minY + pad;
    const d = pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(3)} ${(-p.y).toFixed(3)}`).join(" ");
    // raised runs (bridge, ramps, hills) as separate strokes
    const segs: string[] = [];
    let cur = "";
    pts.forEach((p) => {
      if (p.z > 0.02) cur += `${cur ? "L" : "M"}${p.x.toFixed(3)} ${(-p.y).toFixed(3)} `;
      else if (cur) {
        segs.push(cur);
        cur = "";
      }
    });
    if (cur) segs.push(cur);
    return { path: d, raised: segs, view: `${minX} ${minY} ${w} ${h}`, start: pts[0] };
  }, [course]);
  return (
    <svg viewBox={view} className="h-28 w-full" aria-hidden>
      <path d={path} fill="none" stroke="#2f6bff" strokeWidth={0.14} strokeLinejoin="round" opacity={0.35} />
      <path d={path} fill="none" stroke="#c9ced6" strokeWidth={0.06} strokeLinejoin="round" />
      {raised.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="#f2c200" strokeWidth={0.075} strokeLinecap="round" />
      ))}
      <rect x={start.x - 0.012} y={-start.y - 0.09} width={0.024} height={0.18} fill="#ffffff" />
    </svg>
  );
}

/** `pick`: step 1 of starting a race (course → machine); choosing a course moves on via onPicked. */
export default function CoursesScreen({ pick = false, onPicked }: { pick?: boolean; onPicked?: () => void } = {}) {
  const { hydrated, profile, active, selectCourse } = useGame();
  const [message, setMessage] = useState<string | null>(null);
  const machine = useMemo(() => machineFor(profile), [profile]);
  // built-in courses + the player's own (index follows the profile)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const allCourses = useMemo(() => [...COURSES, ...customCourseList()], [profile.customCourses]);
  // test runs are computed a few at a time after the list is shown (only for unlocked courses)
  const jobs = useMemo(() => allCourses.filter((c) => isCourseUnlocked(c, profile)).map((c) => ({ id: c.id, machine, course: c })), [allCourses, machine, profile]);
  const { results: benches } = useBenches(jobs);
  // test run per course → clean-lap ratio → expected coins per hour of study
  const earnings = useMemo(
    () =>
      Object.fromEntries(
        allCourses.flatMap((c) => {
          const r = benches[c.id];
          if (!r) return [];
          const ratio = cleanRatio(r.laps, r.courseOuts);
          return [[c.id, { ratio, perHour: Math.floor(600 + 600 * (prizeMultiplier(c) - 1) * ratio) }]];
        }),
      ),
    [benches, allCourses],
  );

  if (!hydrated) return <LoadingScreen label="セーブデータを読み込み中" />;

  return (
    <div className="min-h-screen-tab bg-[#0a0c11] pb-16 text-zinc-100">
      <div className="mx-auto flex max-w-2xl flex-col gap-4 p-4">
        <header className="flex items-center justify-between">
          <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
            ← ホーム
          </Link>
          <div className="text-right">
            <div className="text-xs tracking-widest text-sky-300">{pick ? "STEP 1 / 2 ・ コースを選ぶ" : "COURSES"}</div>
            <div className="text-[11px] text-zinc-400">累計 {(profile.lifetimeStudyMs / 3_600_000).toFixed(1)} 時間</div>
          </div>
        </header>
        {active && <div className="rounded-xl bg-amber-500/15 px-3 py-2 text-sm text-amber-200">走行中はコースを変えられません（勉強を終えると変更できます）</div>}
        {message && <div className="rounded-xl bg-white/10 px-3 py-2 text-sm">{message}</div>}

        {[...allCourses].sort((a, b) => (a.unlockHours ?? 0) - (b.unlockHours ?? 0)).map((c) => {
          const unlocked = isCourseUnlocked(c, profile);
          const selected = profile.courseId === c.id;
          const b = benches[c.id];
          const lap = courseGeometry(c).lapLength;
          const left = msUntilUnlock(c, profile);
          return (
            <section key={c.id} className={`rounded-2xl border p-4 ${selected ? "border-sky-400/70 bg-[#121a2b]" : "border-white/10 bg-white/[0.04]"} ${unlocked ? "" : "opacity-60"}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-lg font-semibold">{c.name}</div>
                  <div className="text-xs text-zinc-400">{c.description}</div>
                </div>
                <div className="shrink-0 text-right text-xs text-zinc-400">
                  <div className="text-amber-300">{"★".repeat(difficultyStars(c))}{"☆".repeat(5 - difficultyStars(c))}</div>
                  <div>賞金 ×{prizeMultiplier(c).toFixed(2)}</div>
                  <div>1周 {lap.toFixed(1)} m</div>
                </div>
              </div>
              <CourseMap course={c} />
              <div className="flex flex-wrap gap-1.5">
                {features(c).map((f) => (
                  <span key={f} className="rounded-full bg-white/10 px-2 py-0.5 text-[11px]">
                    {FEATURE_LABEL[f]}
                  </span>
                ))}
              </div>
              {unlocked && !b ? (
                <div className="mt-3 flex items-end justify-between gap-2">
                  <div className="text-xs text-zinc-500">試走を計算中…</div>
                  {pick && (
                    <button onClick={() => { const err = selectCourse(c.id); if (err) setMessage(err); else onPicked?.(); }} className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-black">
                      このコースで走る ›
                    </button>
                  )}
                </div>
              ) : unlocked ? (
                <div className="mt-3 flex items-end justify-between gap-2">
                  <div className="grid grid-cols-4 gap-3 text-xs">
                    <div>
                      <div className="text-zinc-500">予想ラップ</div>
                      <div className="font-mono">{b.bestLapS ? `${b.bestLapS.toFixed(2)} 秒` : "完走できず"}</div>
                    </div>
                    <div>
                      <div className="text-zinc-500">最高速度</div>
                      <div className="font-mono">{(b.topSpeed * 3.6).toFixed(1)} km/h</div>
                    </div>
                    <div>
                      <div className="text-zinc-500">1時間で</div>
                      <div className="font-mono text-amber-300">🪙{earnings[c.id].perHour}</div>
                      <div className="text-[10px] text-zinc-500">完走率 {Math.round(earnings[c.id].ratio * 100)}%</div>
                    </div>
                    <div>
                      <div className="text-zinc-500">飛び出し</div>
                      <div className={`font-mono ${b.cornerRisk > 0.95 ? "text-rose-300" : ""}`}>{b.cornerRisk > 1 ? "飛び出す！" : b.cornerRisk > 0.95 ? "ギリギリ" : "安定"}</div>
                    </div>
                  </div>
                  {pick ? (
                    <button onClick={() => { const err = selected ? null : selectCourse(c.id); if (err) setMessage(err); else onPicked?.(); }} className="shrink-0 rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-black">
                      このコースで走る ›
                    </button>
                  ) : selected ? (
                    <span className="rounded-xl bg-sky-500/20 px-3 py-2 text-sm text-sky-200">選択中</span>
                  ) : (
                    <button
                      disabled={!!active}
                      onClick={() => setMessage(selectCourse(c.id) ?? `「${c.name}」を選びました`)}
                      className="rounded-xl bg-emerald-400 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40"
                    >
                      このコースで走る
                    </button>
                  )}
                </div>
              ) : (
                <div className="mt-3 text-sm text-zinc-300">
                  🔒 累計 {c.unlockHours} 時間で解放（あと {(left / 3_600_000).toFixed(1)} 時間）
                </div>
              )}
            </section>
          );
        })}
        <p className="text-[11px] text-zinc-500">予想ラップなどは、いまのマシンとパーツで試走したシミュレーションの結果です。コインは勉強報酬（1分10枚）に、難しいコースほど高い賞金が上乗せされます。賞金は飛び出さずに走れた周の割合で決まります。飛び出すときは、重いマシン・低い重心・幅の広いローラーなどで安定させよう。</p>
      </div>
    </div>
  );
}
