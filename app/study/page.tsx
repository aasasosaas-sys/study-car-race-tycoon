import type { Metadata } from "next";
import StudyClient from "@/components/study/StudyClient";

export const metadata: Metadata = {
  title: "勉強 × レース",
  description: "勉強した時間だけマシンが走る",
};

export default function StudyPage() {
  return <StudyClient />;
}
