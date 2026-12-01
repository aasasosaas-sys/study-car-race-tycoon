"use client";

/**
 * Publish my own courses (course builder) under a name. Published courses can be raced in time attack by
 * me and my friends only; ghosts on them are shared among friends.
 */
import { useState } from "react";
import { publishCourse, unpublishCourse, type SharedCourse } from "@/cloud/social";
import { useGame } from "@/stores/gameStore";

export default function CoursePublishPanel({ shared, onChanged }: { shared: SharedCourse[]; onChanged: () => void }) {
  const { profile } = useGame();
  const mine = profile.customCourses ?? [];
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (mine.length === 0)
    return <div className="text-xs text-zinc-500">自作コースがありません。「コース作成」で作ったコースを、ここから名前を付けて投稿できます。</div>;

  return (
    <div className="flex flex-col gap-2">
      <p className="text-[11px] text-zinc-400">投稿したコースは、あなたとフレンドだけがタイムアタックで走れます（記録もフレンドの中だけで競います）。</p>
      {note && (
        <div className="rounded-lg bg-sky-500/15 px-3 py-1.5 text-xs text-sky-100" onClick={() => setNote(null)}>
          {note}
        </div>
      )}
      {mine.map((c) => {
        const posted = shared.find((s) => s.mine && s.localId === c.course.id);
        const name = names[c.course.id] ?? posted?.name ?? c.course.name;
        return (
          <div key={c.course.id} className="rounded-xl bg-black/30 p-2 text-sm">
            <div className="flex items-center gap-2">
              <input
                value={name}
                maxLength={30}
                onChange={(e) => setNames((n) => ({ ...n, [c.course.id]: e.target.value }))}
                className="min-w-0 flex-1 rounded-lg bg-white/5 px-2 py-1.5"
                placeholder="コースの名前"
              />
              <button
                disabled={busy === c.course.id || !name.trim()}
                onClick={() => {
                  setBusy(c.course.id);
                  publishCourse(c.course.id, name.trim(), c.course)
                    .then(() => {
                      setNote(`「${name.trim()}」を${posted ? "更新" : "投稿"}しました`);
                      onChanged();
                    })
                    .catch((e) => setNote((e as Error).message))
                    .finally(() => setBusy(null));
                }}
                className="shrink-0 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-40"
              >
                {posted ? "更新" : "投稿"}
              </button>
            </div>
            <div className="mt-1 flex items-center justify-between text-[11px] text-zinc-500">
              <span>
                {c.layout.length}区間{c.judge && !c.judge.verified && " ・ 完走未確認"}
                {posted && <span className="ml-1 text-emerald-300">投稿中（{posted.runners}人が記録あり）</span>}
              </span>
              {posted && (
                <button
                  disabled={busy === c.course.id}
                  onClick={() => {
                    setBusy(c.course.id);
                    unpublishCourse(posted.id)
                      .then(() => {
                        setNote(`「${posted.name}」の投稿をやめました`);
                        onChanged();
                      })
                      .catch((e) => setNote((e as Error).message))
                      .finally(() => setBusy(null));
                  }}
                  className="text-rose-300 underline"
                >
                  投稿をやめる
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
