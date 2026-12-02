"use client";

/** Starting a race: 1. choose the course → 2. choose the machine → the study / race screen. */
import { Component, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";
import CoursesScreen from "@/components/courses/CoursesScreen";
import SimpleMachinePick from "./SimpleMachinePick";
import { useGame } from "@/stores/gameStore";

// the 3D machine picker is loaded only when step 2 opens
const MachineSelect = dynamic(() => import("./MachineSelect"), {
  ssr: false,
  loading: () => <LoadingScreen label="マシンを準備中" />,
});

/** If the 3D picker fails on this device (WebGL, a model, its code chunk), the plain picker takes over. */
class PickerBoundary extends Component<{ children: ReactNode; fallback: (error: string) => ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(err: unknown) {
    return { error: err instanceof Error ? `${err.name}: ${err.message}` : String(err) };
  }
  componentDidCatch(err: unknown) {
    console.error("[race-setup] 3D machine picker failed", err);
  }
  render() {
    return this.state.error !== null ? this.props.fallback(this.state.error) : this.props.children;
  }
}

export default function RaceSetup() {
  const { hydrated, active } = useGame();
  const router = useRouter();
  // ?step=machine: the course is already chosen (e.g. "run on this battle's course")
  const [step, setStep] = useState<"course" | "machine">(() => (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("step") === "machine" ? "machine" : "course"));
  // a race already running: go straight back to it
  useEffect(() => {
    if (hydrated && active) router.replace("/study");
  }, [hydrated, active, router]);
  if (!hydrated || active) return <LoadingScreen label="セーブデータを読み込み中" />;
  if (step === "course") return <CoursesScreen pick onPicked={() => setStep("machine")} />;
  const back = () => setStep("course");
  const race = () => router.push("/study");
  return (
    <PickerBoundary fallback={(error) => <SimpleMachinePick onBack={back} onRace={race} error={error} />}>
      <MachineSelect onBack={back} onRace={race} />
    </PickerBoundary>
  );
}
