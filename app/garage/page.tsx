import type { Metadata } from "next";
import GarageClient from "@/components/garage/GarageClient";

export const metadata: Metadata = {
  title: "ガレージ",
  description: "3D マシンビューア",
};

export default function GaragePage() {
  return <GarageClient />;
}
