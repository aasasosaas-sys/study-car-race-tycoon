"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const TimeAttackScreen = dynamic(() => import("./TimeAttackScreen"), {
  ssr: false,
  loading: () => <LoadingScreen label="タイムアタックを準備中" />,
});

export default function TimeAttackClient() {
  return <TimeAttackScreen />;
}
