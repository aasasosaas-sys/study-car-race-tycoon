"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import LoadingScreen from "@/components/ui/LoadingScreen";
import { useGame } from "@/stores/gameStore";
import type { Segment } from "@/game/circuits/course";
import { courseGeometry } from "@/game/circuits/geometry";
import { findOverlaps } from "@/game/circuits/close";
import { assembleCourse } from "@/game/custom/judge";
import { previewCourse } from "@/game/custom/actions";
import dynamic from "next/dynamic";
const CoursePreview3D = dynamic(() => import("@/components/builder/CoursePreview3D"), { ssr: false });
import type { JudgeResult } from "@/game/custom/types";

/** Palette: every section type with a sensible starting shape. */
const PALETTE: { label: string; make: () => Segment }[] = [
  { label: "直線", make: () => ({ kind: "straight", length: 0.6 }) },
  { label: "左カーブ", make: () => ({ kind: "corner", radius: 0.5, angleDeg: 90 }) },
  { label: "右カーブ", make: () => ({ kind: "corner", radius: 0.5, angleDeg: -90 }) },
  { label: "バンク", make: () => ({ kind: "corner", radius: 0.55, angleDeg: 90, bankDeg: 20 }) },
  { label: "上り坂", make: () => ({ kind: "slope", length: 0.6, gradeDeg: 10 }) },
  { label: "下り坂", make: () => ({ kind: "slope", length: 0.6, gradeDeg: -10 }) },
  { label: "ジャンプ", make: () => ({ kind: "jump", rampLength: 0.4, rampDeg: 12, landLength: 1.0 }) },
  { label: "すき間ジャンプ", make: () => ({ kind: "jump", rampLength: 0.3, rampDeg: 14, landLength: 0.8, gap: 0.15 }) },
  { label: "ウェーブ", make: () => ({ kind: "wave", length: 1.2, amplitude: 0.012, wavelength: 0.4 }) },
  { label: "ウォッシュボード", make: () => ({ kind: "wave", length: 0.96, amplitude: 0.008, wavelength: 0.12, style: "washboard" }) },
  { label: "3連こぶ", make: () => ({ kind: "bumps", length: 0.9, humps: 3, height: 0.03 }) },
  { label: "LC橋", make: () => ({ kind: "lanechange", rampLength: 0.45, rampDeg: 12, bridgeLength: 0.4 }) },
  { label: "らせん", make: () => ({ kind: "corner", radius: 0.45, angleDeg: 360, riseM: 0.2 }) },
  { label: "ロッキング", make: () => ({ kind: "straight", length: 0.9, rocking: true }) },
  { label: "デジタル", make: () => ({ kind: "corner", radius: 0.5, angleDeg: 90, digital: true }) },
];

function segLabel(s: Segment): string {
  switch (s.kind) {
    case "straight":
      return `${s.rocking ? "ロッキング" : "直線"} ${s.length.toFixed(2)}m`;
    case "corner":
      return `${Math.abs(s.angleDeg) >= 360 ? "らせん" : s.digital ? "デジタル" : s.bankDeg ? "バンク" : "カーブ"} ${s.angleDeg > 0 ? "左" : "右"}${Math.abs(s.angleDeg)}° R${s.radius.toFixed(2)}${s.bankDeg ? ` ${s.bankDeg}°` : ""}${s.riseM ? ` ${s.riseM > 0 ? "↑" : "↓"}${Math.abs(s.riseM).toFixed(2)}m` : ""}`;
    case "slope":
      return `${s.gradeDeg >= 0 ? "上り" : "下り"} ${Math.abs(s.gradeDeg)}° ${s.length.toFixed(2)}m`;
    case "wave":
      return `${s.style === "washboard" ? "ウォッシュボード" : "ウェーブ"} ${s.length.toFixed(2)}m`;
    case "bumps":
      return `こぶ×${s.humps} ${s.length.toFixed(2)}m`;
    case "jump":
      return `${s.gap ? "すき間ジャンプ" : "ジャンプ"} ${s.rampDeg}° 着地${s.landLength.toFixed(2)}m${s.gap ? ` すき間${(s.gap * 100).toFixed(0)}cm` : ""}`;
    case "lanechange":
      return `LC橋 ${s.rampDeg}° 橋${s.bridgeLength.toFixed(2)}m`;
  }
}

type Field = { key: string; label: string; min: number; max: number; step: number; unit: string };
function fieldsFor(s: Segment): Field[] {
  switch (s.kind) {
    case "straight":
      return [{ key: "length", label: "長さ", min: 0.1, max: 5, step: 0.05, unit: "m" }];
    case "corner":
      return [
        { key: "angleDeg", label: "角度（＋左／−右）", min: -360, max: 360, step: 5, unit: "°" },
        { key: "radius", label: "半径", min: 0.25, max: 2, step: 0.05, unit: "m" },
        { key: "bankDeg", label: "バンク（−は逆バンク）", min: -20, max: 45, step: 1, unit: "°" },
        { key: "riseM", label: "高さの変化（らせん・ローリング）", min: -0.8, max: 0.8, step: 0.01, unit: "m" },
      ];
    case "slope":
      return [
        { key: "gradeDeg", label: "角度（＋上り／−下り）", min: -60, max: 60, step: 1, unit: "°" },
        { key: "length", label: "長さ", min: 0.1, max: 3, step: 0.05, unit: "m" },
      ];
    case "wave":
      return [
        { key: "length", label: "長さ", min: 0.3, max: 3, step: 0.05, unit: "m" },
        { key: "amplitude", label: "山の高さ", min: 0.002, max: 0.05, step: 0.001, unit: "m" },
        { key: "wavelength", label: "山の間隔", min: 0.08, max: 1, step: 0.01, unit: "m" },
      ];
    case "bumps":
      return [
        { key: "length", label: "長さ", min: 0.3, max: 2.5, step: 0.05, unit: "m" },
        { key: "humps", label: "こぶの数", min: 1, max: 6, step: 1, unit: "個" },
        { key: "height", label: "こぶの高さ", min: 0.01, max: 0.08, step: 0.002, unit: "m" },
      ];
    case "jump":
      return [
        { key: "rampDeg", label: "ジャンプ台の角度", min: 5, max: 35, step: 1, unit: "°" },
        { key: "rampLength", label: "ジャンプ台の長さ", min: 0.1, max: 1, step: 0.05, unit: "m" },
        { key: "landLength", label: "着地の長さ", min: 0.2, max: 3, step: 0.05, unit: "m" },
        { key: "gap", label: "すき間", min: 0, max: 0.5, step: 0.01, unit: "m" },
      ];
    case "lanechange":
      return [
        { key: "rampDeg", label: "坂の角度", min: 5, max: 20, step: 1, unit: "°" },
        { key: "rampLength", label: "坂の長さ", min: 0.2, max: 1, step: 0.05, unit: "m" },
        { key: "bridgeLength", label: "橋の長さ", min: 0.1, max: 1.5, step: 0.05, unit: "m" },
      ];
  }
}

const STARTER_LAYOUT: Segment[] = [
  { kind: "straight", length: 1.5 },
  { kind: "corner", radius: 0.5, angleDeg: 180 },
  { kind: "straight", length: 0.6 },
  { kind: "jump", rampLength: 0.4, rampDeg: 12, landLength: 1.0 },
];

function Plan({ layout, autoClose }: { layout: Segment[]; autoClose: boolean }) {
  const data = useMemo(() => {
    const { segments, error } = assembleCourse("preview", "", layout, autoClose);
    const all = segments.length ? segments : [{ kind: "straight", length: 0.01 } as Segment];
    const g = courseGeometry({ id: "p", name: "", segments: all });
    const userLen = courseGeometry({ id: "u", name: "", segments: layout.length ? layout : all }).lapLength;
    const n = Math.max(60, Math.ceil(g.lapLength / 0.03));
    const pts = Array.from({ length: n + 1 }, (_, i) => ({ s: (i / n) * g.lapLength, ...g.poseAt((i / n) * g.lapLength) }));
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => -p.y);
    const pad = 0.35;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    const w = Math.max(...xs) - minX + pad;
    const h = Math.max(...ys) - minY + pad;
    const maxZ = Math.max(0.15, ...pts.map((p) => p.z));
    const overlaps = findOverlaps(all).map((o) => g.poseAt(o.s1));
    return { pts, view: `${minX} ${minY} ${w} ${h}`, maxZ, userLen, error, overlaps, lap: g.lapLength, closure: g.closureError };
  }, [layout, autoClose]);
  return (
    <div className="rounded-2xl bg-[#0c1018] p-2">
      <svg viewBox={data.view} className="h-56 w-full">
        {data.pts.slice(1).map((p, i) => {
          const a = data.pts[i];
          const closing = a.s > data.userLen;
          const t = a.z / data.maxZ;
          return (
            <line
              key={i}
              x1={a.x}
              y1={-a.y}
              x2={p.x}
              y2={-p.y}
              stroke={closing ? "#6b7280" : `hsl(${210 - 170 * t}, 85%, ${55 + 10 * t}%)`}
              strokeWidth={0.1}
              strokeLinecap="round"
              strokeDasharray={closing ? "0.08 0.06" : undefined}
            />
          );
        })}
        {data.overlaps.map((o, i) => (
          <circle key={i} cx={o.x} cy={-o.y} r={0.12} fill="none" stroke="#ef4444" strokeWidth={0.03} />
        ))}
        <rect x={-0.015} y={-0.1} width={0.03} height={0.2} fill="#fff" />
      </svg>
      <div className="flex flex-wrap justify-between gap-x-3 px-1 text-[11px] text-zinc-400">
        <span>1周 {data.lap.toFixed(1)} m（点線＝自動でつないだ部分）</span>
        <span>最高 {(data.maxZ * 100).toFixed(0)} cm</span>
        {data.overlaps.length > 0 && <span className="text-rose-300">重なり {data.overlaps.length}か所</span>}
        {data.error && <span className="text-rose-300">{data.error}</span>}
        {!autoClose && data.closure > 0.01 && <span className="text-amber-300">閉じていません（{(data.closure * 100).toFixed(0)}cm）</span>}
      </div>
    </div>
  );
}

/** Live 3D picture of the course in the venue (rendered on the spot, free; off by default to save battery). */
function PreviewToggle({ layout, autoClose }: { layout: Segment[]; autoClose: boolean }) {
  const [on, setOn] = useState(false);
  const course = useMemo(() => {
    const { segments } = assembleCourse("preview-3d", "", layout, autoClose);
    return { id: "preview-3d", name: "", segments: segments.length ? segments : [{ kind: "straight", length: 0.01 } as Segment] };
  }, [layout, autoClose]);
  return (
    <div className="space-y-2">
      <button onClick={() => setOn((v) => !v)} className={`w-full rounded-xl py-2 text-sm font-semibold ${on ? "bg-sky-500 text-black" : "bg-white/10"}`}>
        {on ? "3Dイメージを閉じる" : "🖼 3Dイメージを見る（会場に置いた完成イメージ）"}
      </button>
      {on && <CoursePreview3D course={course} />}
    </div>
  );
}

export default function CourseBuilder() {
  const router = useRouter();
  const { hydrated, profile, saveCourse, deleteCourse, selectCourse, active } = useGame();
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [name, setName] = useState("マイコース");
  const [layout, setLayout] = useState<Segment[]>(STARTER_LAYOUT);
  const [sel, setSel] = useState<number>(STARTER_LAYOUT.length - 1);
  const [autoClose, setAutoClose] = useState(true);
  const [judge, setJudge] = useState<JudgeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!hydrated) return <LoadingScreen label="セーブデータを読み込み中" />;

  const edit = (next: Segment[], nextSel = sel) => {
    setLayout(next);
    setSel(Math.max(0, Math.min(next.length - 1, nextSel)));
    setJudge(null);
  };
  const add = (make: () => Segment) => {
    const at = layout.length ? sel + 1 : 0;
    edit([...layout.slice(0, at), make(), ...layout.slice(at)], at);
  };
  const setField = (key: string, value: number) => {
    const s = { ...(layout[sel] as Record<string, unknown>) } as Record<string, unknown>;
    if (key === "gap" && value === 0) delete s.gap;
    else s[key] = value;
    edit(layout.map((x, i) => (i === sel ? (s as unknown as Segment) : x)));
  };
  const runJudge = () => {
    setBusy(true);
    setTimeout(() => {
      setJudge(previewCourse(editingId ?? "custom-preview", name, layout, autoClose, Date.now()).judge);
      setBusy(false);
    }, 20);
  };
  const save = () => {
    const err = saveCourse({ id: editingId, name, layout, autoClose });
    if (err) return setMessage(err);
    const saved = useGame.getState().profile.customCourses;
    const cc = editingId ? saved.find((c) => c.course.id === editingId) : saved[saved.length - 1];
    if (cc) {
      setEditingId(cc.course.id);
      setJudge(cc.judge);
    }
    setMessage(`「${name}」を保存しました${cc?.judge && !cc.judge.verified ? "（完走未確認のコースとして保存）" : ""}`);
  };
  const cur = layout[sel];

  return (
    <div className="min-h-screen-tab bg-[#0a0c11] pb-24 text-zinc-100">
      <div className="mx-auto flex max-w-2xl flex-col gap-3 p-4">
        <header className="flex items-center justify-between gap-2">
          <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
            ← ホーム
          </Link>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} className="min-w-0 flex-1 rounded-lg bg-white/10 px-3 py-1.5 text-sm" aria-label="コース名" />
          <button
            onClick={() => {
              setEditingId(undefined);
              setName("マイコース");
              edit(STARTER_LAYOUT, STARTER_LAYOUT.length - 1);
            }}
            className="rounded-lg bg-white/10 px-3 py-1.5 text-sm"
          >
            新規
          </button>
        </header>

        <div className="sticky top-0 z-10">
          <Plan layout={layout} autoClose={autoClose} />
          <PreviewToggle layout={layout} autoClose={autoClose} />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PALETTE.map((p) => (
            <button key={p.label} onClick={() => add(p.make)} className="rounded-full bg-sky-500/20 px-3 py-1 text-xs text-sky-100">
              ＋{p.label}
            </button>
          ))}
        </div>

        <section className="rounded-2xl bg-white/5 p-2">
          <div className="mb-1 flex items-center justify-between px-1 text-xs text-zinc-400">
            <span>区間（{layout.length}）— タップで選んで調整</span>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={autoClose} onChange={(e) => { setAutoClose(e.target.checked); setJudge(null); }} />
              最後は自動でスタートへつなぐ
            </label>
          </div>
          <ol className="flex max-h-56 flex-col gap-1 overflow-y-auto">
            {layout.map((s, i) => (
              <li key={i}>
                <button onClick={() => setSel(i)} className={`w-full rounded-lg px-2 py-1.5 text-left text-xs ${i === sel ? "bg-sky-500/30" : "bg-white/5"}`}>
                  {i + 1}. {segLabel(s)}
                </button>
              </li>
            ))}
          </ol>
          {cur && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              <button disabled={sel === 0} onClick={() => edit(layout.map((x, i) => (i === sel - 1 ? layout[sel] : i === sel ? layout[sel - 1] : x)), sel - 1)} className="rounded bg-white/10 px-2 py-1 text-xs disabled:opacity-30">
                ↑ 前へ
              </button>
              <button disabled={sel === layout.length - 1} onClick={() => edit(layout.map((x, i) => (i === sel + 1 ? layout[sel] : i === sel ? layout[sel + 1] : x)), sel + 1)} className="rounded bg-white/10 px-2 py-1 text-xs disabled:opacity-30">
                ↓ 後ろへ
              </button>
              <button onClick={() => edit([...layout.slice(0, sel + 1), { ...cur }, ...layout.slice(sel + 1)], sel + 1)} className="rounded bg-white/10 px-2 py-1 text-xs">
                複製
              </button>
              <button onClick={() => edit(layout.filter((_, i) => i !== sel), sel - 1)} className="rounded bg-rose-500/30 px-2 py-1 text-xs">
                削除
              </button>
            </div>
          )}
        </section>

        {cur && (
          <section className="rounded-2xl bg-white/5 p-3">
            <div className="mb-2 text-sm font-semibold">{segLabel(cur)}</div>
            {fieldsFor(cur).map((f) => {
              const v = Number((cur as unknown as Record<string, number>)[f.key] ?? 0);
              return (
                <label key={f.key} className="mb-2 block text-xs">
                  <div className="flex justify-between text-zinc-400">
                    <span>{f.label}</span>
                    <span className="font-mono text-zinc-100">
                      {f.step < 0.01 ? v.toFixed(3) : f.step < 1 ? v.toFixed(2) : v}
                      {f.unit}
                    </span>
                  </div>
                  <input type="range" min={f.min} max={f.max} step={f.step} value={v} onChange={(e) => setField(f.key, Number(e.target.value))} className="w-full accent-sky-400" />
                </label>
              );
            })}
          </section>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button onClick={runJudge} disabled={busy || !layout.length} className="rounded-xl bg-amber-400 py-3 font-semibold text-black disabled:opacity-40">
            {busy ? "テスト走行中…" : "🏁 テスト走行で審査"}
          </button>
          <button onClick={save} disabled={!layout.length} className="rounded-xl bg-emerald-400 py-3 font-semibold text-black disabled:opacity-40">
            💾 保存
          </button>
        </div>
        {message && <div className="rounded-xl bg-white/10 px-3 py-2 text-sm">{message}</div>}

        {judge && (
          <section className="rounded-2xl bg-white/5 p-3 text-sm">
            <div className="flex items-baseline justify-between">
              <span className="font-semibold">審査結果</span>
              <span className="text-amber-300">
                難易度 {Math.round(judge.difficulty * 100)}% ／ 賞金 ×{judge.multiplier.toFixed(2)}
              </span>
            </div>
            <table className="mt-2 w-full text-xs">
              <thead className="text-zinc-500">
                <tr>
                  <th className="text-left">基準マシン（5分）</th>
                  <th>周回</th>
                  <th>飛び出し</th>
                  <th>完走率</th>
                </tr>
              </thead>
              <tbody>
                {judge.runs.map((r) => (
                  <tr key={r.build} className="text-center">
                    <td className="text-left">{r.label}</td>
                    <td>{r.laps}</td>
                    <td>{r.courseOuts}</td>
                    <td className={r.cleanRatio < 0.5 ? "text-rose-300" : ""}>{Math.round(r.cleanRatio * 100)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {judge.warnings.map((w) => (
              <div key={w} className="mt-1 text-xs text-amber-200">
                ⚠ {w}
              </div>
            ))}
            <div className="mt-1 text-[11px] text-zinc-500">賞金は「勉強報酬 ×（倍率−1）× あなたのマシンの完走率」。基準マシンが完走できなくても保存できます。</div>
          </section>
        )}

        <section className="rounded-2xl bg-white/5 p-3">
          <div className="mb-2 text-xs text-zinc-400">保存した自作コース（{profile.customCourses.length}）</div>
          {profile.customCourses.length === 0 && <div className="text-xs text-zinc-500">まだありません</div>}
          <div className="flex flex-col gap-1.5">
            {profile.customCourses.map((c) => (
              <div key={c.course.id} className="flex items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5 text-xs">
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{c.course.name}</div>
                  <div className="text-zinc-400">
                    ×{(c.judge?.multiplier ?? 1).toFixed(2)}
                    {c.judge && !c.judge.verified ? "・完走未確認" : ""}
                    {profile.courseId === c.course.id ? "・走行コース" : ""}
                  </div>
                </div>
                <button
                  onClick={() => {
                    setEditingId(c.course.id);
                    setName(c.course.name);
                    setAutoClose(c.autoClose);
                    edit(c.layout, c.layout.length - 1);
                    setJudge(c.judge);
                  }}
                  className="rounded bg-white/10 px-2 py-1"
                >
                  編集
                </button>
                <button
                  disabled={!!active}
                  onClick={() => {
                    const err = selectCourse(c.course.id);
                    if (err) setMessage(err);
                    else router.push("/study");
                  }}
                  className="rounded bg-emerald-500/30 px-2 py-1 disabled:opacity-40"
                >
                  走る
                </button>
                <button onClick={() => setMessage(deleteCourse(c.course.id) ?? `「${c.course.name}」を削除しました`)} className="rounded bg-rose-500/30 px-2 py-1">
                  削除
                </button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
