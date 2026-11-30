import type { Metadata } from "next";
import WorkshopClient from "@/components/workshop/WorkshopClient";

export const metadata: Metadata = {
  title: "ワークショップ",
  description: "マシンの塗装・ボディ改造と、自作カーづくり",
};

export default function WorkshopPage() {
  return <WorkshopClient />;
}