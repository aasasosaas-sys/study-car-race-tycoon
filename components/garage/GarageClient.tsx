"use client";

import dynamic from "next/dynamic";
import LoadingScreen from "@/components/ui/LoadingScreen";

// three.js needs the browser (WebGL), so the viewer is client-only.
const GarageViewer = dynamic(() => import("./GarageViewer"), {
  ssr: false,
  loading: () => <LoadingScreen label="ガレージを準備中" />,
});

export default function GarageClient() {
  return <GarageViewer />;
}
