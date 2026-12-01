"use client";

/** A ghost's machine settings: the machine, every part fitted, paint, body work and research. */
import { CATEGORY_LABEL, getPart, type PartCategory } from "@/game/parts/catalog";
import { LINEUP } from "@/game/machines/lineup";
import { RESEARCH } from "@/game/research/tree";
import type { GhostLook } from "@/cloud/social";

const CATEGORIES = Object.keys(CATEGORY_LABEL) as PartCategory[];

export default function GhostSetup({ look, machine }: { look: GhostLook | undefined; machine: string | null }) {
  const l = look ?? {};
  const model = LINEUP.find((m) => m.id === (l.model ?? machine)) ?? LINEUP.find((m) => m.id === machine);
  const ops = l.work?.ops ?? [];
  const drills = ops.filter((o) => o.t === "drill").length;
  const sands = ops.filter((o) => o.t === "sand").length;
  const paints = ops.filter((o) => o.t === "paint").length;
  const equipped = l.equipped ?? {};
  return (
    <div className="mt-1 rounded-lg bg-black/40 p-2 text-[11px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>
          マシン <b>{l.nickname || model?.name || "不明"}</b>
          {l.nickname && model && <span className="text-zinc-500">（{model.name}）</span>}
        </span>
        {l.paint && (
          <span className="flex items-center gap-1">
            塗装 <span className="inline-block h-3 w-3 rounded-full border border-white/30" style={{ background: l.paint }} />
          </span>
        )}
        {ops.length > 0 && (
          <span>
            加工 穴{drills}・削り{sands}・塗り{paints}
          </span>
        )}
        {l.research && <span>研究 {RESEARCH.filter((r) => l.research!.includes(r.id)).length}/{RESEARCH.length}</span>}
      </div>
      {Object.keys(equipped).length > 0 ? (
        <div className="mt-1 grid grid-cols-2 gap-x-3 gap-y-0.5">
          {CATEGORIES.filter((c) => equipped[c]).map((c) => (
            <div key={c} className="flex min-w-0 gap-1">
              <span className="shrink-0 text-sky-300">{CATEGORY_LABEL[c]}</span>
              <span className="truncate text-zinc-200">{getPart(equipped[c])?.name ?? equipped[c]}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-1 text-zinc-500">パーツの記録がありません（古い記録）</div>
      )}
    </div>
  );
}
