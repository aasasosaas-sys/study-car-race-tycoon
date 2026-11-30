"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const HomeScreen = dynamic(() => import("./HomeScreen"), {
  ssr: false,
  loading: () => <LoadingScreen label="準備中" />,
});

export default function HomeClient() {
  return <HomeScreen />;
}
