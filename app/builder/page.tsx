import type { Metadata } from "next";
import BuilderClient from "@/components/builder/BuilderClient";

export const metadata: Metadata = {
  title: "コースビルダー",
  description: "自分だけのコースを作って、テスト走行で審査する",
};

export default function BuilderPage() {
  return <BuilderClient />;
}