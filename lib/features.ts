/**
 * Feature switches decided at build time.
 * The ultra machine models (~15MB each) are left out of the web (GitHub Pages) build: they are only
 * offered when the app runs locally on the PC (`next dev` / a non-export build).
 */
export const ULTRA_ENABLED = process.env.NEXT_PUBLIC_ULTRA === "1";
