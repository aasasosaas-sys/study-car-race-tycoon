"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const SettingsScreen = dynamic(() => import("./SettingsScreen"), {
  ssr: false,
  loading: () => <LoadingScreen label="準備中" />,
});

export default function SettingsClient() {
  return <SettingsScreen />;
}
