import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": import.meta.dirname } },
  // races of an hour or two take a few seconds; GitHub Actions runners are ~3x slower than a desktop
  test: { include: ["tests/**/*.test.ts"], environment: "node", testTimeout: 30_000 },
});
