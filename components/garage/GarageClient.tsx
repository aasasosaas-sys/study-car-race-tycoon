"use client";

import dynamic from "next/dynamic";

// three.js needs the browser (WebGL), so the viewer is client-only.
const GarageViewer = dynamic(() => import("./GarageViewer"), {
  ssr: false,
  loading: () => (
    <div className="flex h-[100dvh] items-center justify-center bg-[#0a0c11] text-sm text-zinc-300">ガレージを準備中…</div>
  ),
});

export default function GarageClient() {
  return <GarageViewer />;
}
