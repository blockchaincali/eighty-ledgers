import { defineConfig } from "vitest/config";

export default defineConfig({
  root: "web",
  base: "./",
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 1500 },
  test: { root: ".", include: ["web/test/**/*.test.ts"] },
});
