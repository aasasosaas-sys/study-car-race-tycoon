"use client";

import dynamic from "next/dynamic";

// IndexedDB (saved progress) and WebGL are browser-only.
const StudyScreen = dynamic(() => import("./StudyScreen"), {
  ssr: false,
  loading: () => <div className="flex h-[100dvh] items-center justify-center bg-[#0a0c11] text-sm text-zinc-400">準備中…</div>,
});

export default function StudyClient() {
  return <StudyScreen />;
}
