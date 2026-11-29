import type { Metadata } from "next";
import ShopClient from "@/components/shop/ShopClient";

export const metadata: Metadata = {
  title: "ショップ・セッティング",
  description: "パーツの購入と交換",
};

export default function ShopPage() {
  return <ShopClient />;
}
