"use client";

import dynamic from "next/dynamic";

const SettingsScreen = dynamic(() => import("./SettingsScreen"), {
  ssr: false,
  loading: () => <div className="flex h-[100dvh] items-center justify-center bg-[#0a0c11] text-sm text-zinc-400">準備中…</div>,
});

export default function SettingsClient() {
  return <SettingsScreen />;
}
