"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const Workshop = dynamic(() => import("./Workshop"), {
  ssr: false,
  loading: () => <LoadingScreen label="ワークショップを準備中" />,
});

export default function WorkshopClient() {
  return <Workshop />;
}