"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const CoursesScreen = dynamic(() => import("./CoursesScreen"), {
  ssr: false,
  loading: () => <LoadingScreen label="コースを準備中" />,
});

export default function CoursesClient() {
  return <CoursesScreen />;
}
