import type { NextConfig } from "next";

// STATIC_EXPORT=1 builds a static site into ./out (used for GitHub Pages).
// NEXT_PUBLIC_BASE_PATH is the sub-path the site is served from, e.g. "/study-car-race-tycoon".
const staticExport = process.env.STATIC_EXPORT === "1";
const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";

const nextConfig: NextConfig = {
  // the ultra machine models are not deployed to the web build (see lib/features.ts)
  env: { NEXT_PUBLIC_ULTRA: staticExport ? "0" : "1" },
  // Cache Components / partial prefetching need a server (PPR); not available in static export mode
  cacheComponents: !staticExport,
  partialPrefetching: !staticExport,
  ...(staticExport
    ? {
        output: "export" as const,
        basePath,
        trailingSlash: true,
        images: { unoptimized: true },
      }
    : {}),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
