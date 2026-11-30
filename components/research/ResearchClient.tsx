"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const ResearchScreen = dynamic(() => import("./ResearchScreen"), {
  ssr: false,
  loading: () => <LoadingScreen label="研究所を準備中" />,
});

export default function ResearchClient() {
  return <ResearchScreen />;
}
