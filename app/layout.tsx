import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import TabBar from "@/components/ui/TabBar";
import CloudSync from "@/components/cloud/CloudSync";
import AccountGate from "@/components/cloud/AccountGate";
import FastLoad from "@/components/app/FastLoad";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "勉強サーキット",
  description: "勉強した時間だけミニ四駆が走る、勉強記録×レーシングゲーム",
  applicationName: "勉強サーキット",
  // static file (public/manifest.webmanifest) with relative URLs: works in dev (cacheComponents) and in the
  // GitHub Pages static export alike; only the link needs the deployment base path
  manifest: `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/manifest.webmanifest`,
  appleWebApp: { capable: true, title: "勉強サーキット", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  themeColor: "#0a0c11",
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ja"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <TabBar />
        <CloudSync />
        <AccountGate />
        <FastLoad />
      </body>
    </html>
  );
}
