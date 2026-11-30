"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const RaceSetup = dynamic(() => import("./RaceSetup"), {
  ssr: false,
  loading: () => <LoadingScreen label="レースを準備中" />,
});

export default function RaceSetupClient() {
  return <RaceSetup />;
}
