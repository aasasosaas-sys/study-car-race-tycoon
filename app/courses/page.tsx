import type { Metadata } from "next";
import CoursesClient from "@/components/courses/CoursesClient";

export const metadata: Metadata = {
  title: "コース選択",
  description: "走らせるサーキットを選ぶ",
};

export default function CoursesPage() {
  return <CoursesClient />;
}
