import type { MetadataRoute } from "next";

// Static export for GitHub Pages: the site lives under NEXT_PUBLIC_BASE_PATH, so every URL here carries it.
// (No `dynamic` config: it conflicts with cacheComponents in dev; the manifest is static anyway.)

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "勉強サーキット",
    short_name: "勉強サーキット",
    description: "勉強した時間だけミニ四駆が走る、勉強記録×レーシングゲーム",
    id: `${base}/`,
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a0c11",
    theme_color: "#0a0c11",
    lang: "ja",
    categories: ["education", "games", "productivity"],
    icons: [
      { src: `${base}/icons/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${base}/icons/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${base}/icons/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
