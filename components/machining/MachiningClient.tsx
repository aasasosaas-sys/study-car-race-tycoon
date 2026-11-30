"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import LoadingScreen from "@/components/ui/LoadingScreen";

const MachiningEditor = dynamic(() => import("./MachiningEditor"), {
  ssr: false,
  loading: () => <LoadingScreen label="加工台を準備中" />,
});

export default function MachiningClient() {
  return (
    <Suspense fallback={<LoadingScreen label="加工台を準備中" />}>
      <MachiningEditor />
    </Suspense>
  );
}