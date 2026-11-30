import type { Metadata } from "next";
import SettingsClient from "@/components/settings/SettingsClient";

export const metadata: Metadata = {
  title: "画質設定",
  description: "3D 表示の画質を調整する",
};

export default function SettingsPage() {
  return <SettingsClient />;
}
