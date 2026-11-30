import type { Metadata } from "next";
import MachiningClient from "@/components/machining/MachiningClient";

export const metadata: Metadata = {
  title: "加工台",
  description: "ドリルで穴を開け、やすりで削り、スプレーとペンで描く",
};

export default function MachiningPage() {
  return <MachiningClient />;
}