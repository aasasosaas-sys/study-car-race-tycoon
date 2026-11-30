import type { Metadata } from "next";
import RaceSetupClient from "@/components/race-setup/RaceSetupClient";

export const metadata: Metadata = {
  title: "レースを始める",
  description: "コースを選んで、マシンを選んで、勉強スタート",
};

export default function RacePage() {
  return <RaceSetupClient />;
}
