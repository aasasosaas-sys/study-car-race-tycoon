"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const FriendsScreen = dynamic(() => import("./FriendsScreen"), {
  ssr: false,
  loading: () => <LoadingScreen label="フレンドを読み込み中" />,
});

export default function FriendsClient() {
  return <FriendsScreen />;
}
