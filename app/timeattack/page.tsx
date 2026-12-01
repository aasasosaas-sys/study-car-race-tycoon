import type { Metadata } from "next";
import TimeAttackClient from "@/components/timeattack/TimeAttackClient";

export const metadata: Metadata = {
  title: "タイムアタック",
  description: "4周のタイムをゴーストと競う",
};

export default function TimeAttackPage() {
  return <TimeAttackClient />;
}
