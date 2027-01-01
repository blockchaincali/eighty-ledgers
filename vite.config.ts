import { defineConfig } from "vitest/config";

// Link previews need a full address. Vercel gives its own; anywhere else it is the GitHub Pages copy.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = host ? `https://${host}` : "https://blockchaincali.github.io/eighty-ledgers";

export default defineConfig({
  root: "web",
  base: "./",
  plugins: [{ name: "site-address", transformIndexHtml: { order: "pre", handler: (html: string) => html.replaceAll("%SITE%", site) } }],
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 1500 },
  test: { root: ".", include: ["web/test/**/*.test.ts"] },
});
