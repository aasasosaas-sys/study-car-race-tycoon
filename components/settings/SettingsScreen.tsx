"use client";

import Link from "next/link";
import AccountPanel from "@/components/cloud/AccountPanel";
import FriendRequestSetting from "@/components/settings/FriendRequestSetting";
import { useEffect, useState } from "react";
import { useGame } from "@/stores/gameStore";
import { machineFor } from "@/game/catalog";
import { previewMachineSound } from "@/audio/preview";
import { useSoundSettings } from "@/audio/useSoundSettings";
import { audioLevel } from "@/audio/context";
import { ULTRA_ENABLED } from "@/lib/features";
import { availablePresets, PRESET_LABEL, PRESETS, autoPreset, isLikelyMobile, useGraphics, useSettings, type GraphicsDetail, type QualityPreset } from "@/stores/settingsStore";

const PRESET_NOTE: Record<QualityPreset, string> = {
  auto: "端末に合わせて自動で選びます。重くなったら自動で下げます",
  ultra: "高性能なPC向け。レース中も超高画質モデル（約46万ポリゴン・4Kテクスチャ）で走らせる。読み込みに時間がかかる",
  high: "PC向け。高品質モデル・影・反射・透けるキャノピー",
  medium: "スマホ・タブレット向けのバランス",
  low: "古い端末・電池節約向け。軽量モデル、影なし",
};

const LOD_LABEL = ["高品質", "標準", "軽量", "超高画質"] as const;

function gpuName(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return "WebGL 非対応";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "不明";
  } catch {
    return "不明";
  }
}

export default function SettingsScreen() {
  const s = useSettings();
  const g = useGraphics();
  useSoundSettings();
  const profile = useGame((x) => x.profile);
  const [gpu, setGpu] = useState("…");
  useEffect(() => setGpu(gpuName()), []);

  const custom = Object.keys(s.overrides).length > 0;
  const set = <K extends keyof GraphicsDetail>(k: K, v: GraphicsDetail[K]) => s.setDetail(k, v);

  return (
    <div className="min-h-screen-tab bg-[#0a0c11] pb-16 text-zinc-100">
      <div className="mx-auto flex max-w-xl flex-col gap-4 p-4">
        <header className="flex items-center justify-between">
          <Link href="/" className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
            ← ホーム
          </Link>
          <h1 className="text-lg font-semibold">設定</h1>
          <span className="w-16" />
        </header>

        <AccountPanel />
        <FriendRequestSetting />
        <div className="-mb-2 text-xs font-semibold tracking-widest text-zinc-400">画質</div>

        <section className="rounded-2xl bg-white/5 p-3">
          <div className="mb-2 text-xs text-zinc-400">プリセット{custom && "（カスタム調整中）"}</div>
          <div className="grid grid-cols-5 gap-2">
            {availablePresets().map((p) => (
              <button
                key={p}
                onClick={() => s.setPreset(p)}
                className={`rounded-xl py-3 text-sm font-semibold ${s.preset === p && !custom ? "bg-sky-500 text-black" : s.preset === p ? "bg-sky-500/40" : "bg-white/10"}`}
              >
                {PRESET_LABEL[p]}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-zinc-400">
            {PRESET_NOTE[s.preset]}
            {s.preset === "auto" && `（この端末では「${PRESET_LABEL[autoPreset()]}」）`}
          </p>
        </section>

        <section className="flex flex-col divide-y divide-white/5 rounded-2xl bg-white/5 px-3">
          <Row label="解像度" note="高いほどくっきり・重い">
            <Segmented value={g.maxDpr} options={[[1, "標準"], [1.5, "高"], [2, "最高"]]} onChange={(v) => set("maxDpr", v)} />
          </Row>
          <Row label="フレームレート上限" note="下げると電池と発熱を抑えられる">
            <Segmented value={g.fpsLimit} options={[[30, "30"], [60, "60"], [120, "120"], [0, "無制限"]]} onChange={(v) => set("fpsLimit", v)} />
          </Row>
          <Row label="レースのモデル" note="走行画面のマシンの細かさ">
            <Segmented value={g.raceLod} options={[...(ULTRA_ENABLED ? [[3, LOD_LABEL[3]] as [0 | 1 | 2 | 3, string]] : []), [0, LOD_LABEL[0]], [1, LOD_LABEL[1]], [2, LOD_LABEL[2]]]} onChange={(v) => set("raceLod", v)} />
          </Row>
          <Row label="ガレージのモデル" note="3D ビューアの初期表示">
            <Segmented value={g.garageLod} options={[[0, LOD_LABEL[0]], [1, LOD_LABEL[1]], [2, LOD_LABEL[2]]]} onChange={(v) => set("garageLod", v)} />
          </Row>
          <Row label="反射の細かさ" note="塗装や金属の映り込み">
            <Segmented value={g.reflections} options={[[64, "低"], [128, "中"], [256, "高"]]} onChange={(v) => set("reflections", v)} />
          </Row>
          <Row label="影">
            <Toggle value={g.shadows} onChange={(v) => set("shadows", v)} />
          </Row>
          <Row label="アンチエイリアス" note="ふちのギザギザを減らす（変更すると画面を作り直します）">
            <Toggle value={g.antialias} onChange={(v) => set("antialias", v)} />
          </Row>
          <Row label="透けるキャノピー" note="ガラスの透過表現（重い）">
            <Toggle value={g.glassTransmission} onChange={(v) => set("glassTransmission", v)} />
          </Row>
          <Row label="自動で画質を下げる" note="動きがカクついたら自動で軽くする">
            <Toggle value={g.adaptive} onChange={(v) => set("adaptive", v)} />
          </Row>
          <Row label="FPS を表示">
            <Toggle value={s.showFps} onChange={s.setShowFps} />
          </Row>
        </section>

        <section className="flex flex-col divide-y divide-white/5 rounded-2xl bg-white/5 px-3">
          <div className="pt-3 text-xs text-zinc-400">サウンド</div>
          <Row label="効果音" note="モーター・ギア・タイヤ・ローラーの音は装着したパーツで変わります">
            <Toggle value={s.soundOn} onChange={s.setSoundOn} />
          </Row>
          <Row label="音量">
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(s.soundVolume * 100)}
                onChange={(e) => s.setSoundVolume(Number(e.target.value) / 100)}
                className="w-28 accent-sky-400"
                aria-label="音量"
              />
              <span className="w-8 text-right font-mono text-xs">{Math.round(s.soundVolume * 100)}</span>
            </div>
          </Row>
          <Row label="試しに鳴らす" note="いまのマシンで加速・コーナー・ウォッシュボードを再生">
            <button
              disabled={!s.soundOn}
              onClick={() => previewMachineSound(machineFor(profile), profile.parts.equipped, 4)}
              className="rounded-lg bg-sky-500 px-3 py-1.5 text-sm font-semibold text-black disabled:opacity-40"
            >
              🔊 再生
            </button>
          </Row>
          <Row label="出力レベル">
            <LevelMeter />
          </Row>
        </section>

        <button onClick={s.reset} className="rounded-xl bg-white/10 py-2.5 text-sm">
          初期設定に戻す
        </button>

        <section className="rounded-2xl bg-white/5 p-3 text-xs text-zinc-400">
          <div>端末: {isLikelyMobile() ? "スマホ / タブレット" : "PC"}</div>
          <div className="break-all">GPU: {gpu}</div>
          <div>画面の倍率: {typeof window !== "undefined" ? window.devicePixelRatio : "-"}（描画は最大 {g.maxDpr} 倍）</div>
          <div className="mt-1">設定はこの端末のブラウザに保存されます。</div>
        </section>

        <details className="rounded-2xl bg-white/5 p-3 text-xs text-zinc-400">
          <summary className="cursor-pointer">プリセットの中身</summary>
          <table className="mt-2 w-full text-left">
            <tbody>
              {(["high", "medium", "low"] as const).map((p) => (
                <tr key={p}>
                  <td className="pr-2 font-semibold text-zinc-200">{PRESET_LABEL[p]}</td>
                  <td>
                    {PRESETS[p].fpsLimit ? `${PRESETS[p].fpsLimit}fps` : "fps無制限"} / 解像度×{PRESETS[p].maxDpr} / 影{PRESETS[p].shadows ? "あり" : "なし"} / 反射{PRESETS[p].reflections} / レース{LOD_LABEL[PRESETS[p].raceLod]} / ガレージ{LOD_LABEL[PRESETS[p].garageLod]}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
    </div>
  );
}

function Row({ label, note, children }: { label: string; note?: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div>
        <div className="text-sm">{label}</div>
        {note && <div className="text-[11px] text-zinc-500">{note}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={value} onClick={() => onChange(!value)} className={`relative h-7 w-12 rounded-full transition ${value ? "bg-sky-500" : "bg-white/15"}`}>
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${value ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

function Segmented<T extends number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-lg bg-white/10 p-0.5 text-xs">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)} className={`rounded-md px-2.5 py-1.5 ${value === v ? "bg-sky-500 text-black" : ""}`}>
          {l}
        </button>
      ))}
    </div>
  );
}

function LevelMeter() {
  const [lv, setLv] = useState(0);
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      setLv(audioLevel());
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div className="h-2 w-28 overflow-hidden rounded-full bg-white/10" role="meter" aria-label="出力レベル" aria-valuenow={Math.round(lv * 100)}>
      <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-amber-300" style={{ width: `${Math.min(100, lv * 300)}%` }} />
    </div>
  );
}
