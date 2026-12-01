import type { Metadata } from "next";
import FriendsClient from "@/components/friends/FriendsClient";

export const metadata: Metadata = {
  title: "フレンド",
  description: "フレンドの勉強の様子と、勉強時間のランキング",
};

export default function FriendsPage() {
  return <FriendsClient />;
}
