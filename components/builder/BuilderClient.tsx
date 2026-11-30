"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

const CourseBuilder = dynamic(() => import("./CourseBuilder"), {
  ssr: false,
  loading: () => <LoadingScreen label="コースビルダーを準備中" />,
});

export default function BuilderClient() {
  return <CourseBuilder />;
}