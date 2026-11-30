import type { Metadata } from "next";
import ResearchClient from "@/components/research/ResearchClient";

export const metadata: Metadata = {
  title: "研究所",
  description: "研究ポイントで技術を研究し、メダルを交換する",
};

export default function ResearchPage() {
  return <ResearchClient />;
}
