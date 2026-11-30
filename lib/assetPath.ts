/**
 * Public asset URL with the deployment base path (GitHub Pages serves the site under /<repo>/).
 * next/link applies basePath automatically, but raw URLs (GLB, metadata, <img>) need this.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

export function asset(path: string): string {
  return `${BASE_PATH}${path}`;
}
