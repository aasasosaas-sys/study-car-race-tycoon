"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

// IndexedDB (saved progress) and WebGL are browser-only.
const StudyScreen = dynamic(() => import("./StudyScreen"), {
  ssr: false,
  loading: () => <LoadingScreen label="コースを準備中" />,
});

export default function StudyClient() {
  return <StudyScreen />;
}
