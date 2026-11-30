"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const ShopScreen = dynamic(() => import("./ShopScreen"), {
  ssr: false,
  loading: () => <LoadingScreen label="ショップを準備中" />,
});

export default function ShopClient() {
  return <ShopScreen />;
}
