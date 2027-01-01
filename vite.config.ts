import { defineConfig } from "vitest/config";

// Link previews need a full address. Vercel gives its own; anywhere else it is the GitHub Pages copy.
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const site = host ? `https://${host}` : "https://blockchaincali.github.io/eighty-ledgers";

export default defineConfig({
  root: "web",
  base: "./",
  plugins: [{
    // Run the Vercel function in development, so Passepartout works on localhost with ORBIO_API_KEY set.
    name: "guide", configureServer(server) {
      server.middlewares.use("/api/guide", async (req, res) => {
        const api = await server.ssrLoadModule("/../api/guide.ts"), body: Buffer[] = [];
        for await (const part of req) body.push(part as Buffer);
        const r: Response = await api[req.method!](new Request("http://localhost/api/guide", { method: req.method, ...(body.length ? { body: Buffer.concat(body).toString() } : {}) }));
        res.statusCode = r.status; res.setHeader("content-type", "application/json"); res.end(await r.text());
      });
    },
  }, { name: "site-address", transformIndexHtml: { order: "pre", handler: (html: string) => html.replaceAll("%SITE%", site) } }],
  build: { outDir: "../dist", emptyOutDir: true, target: "es2022", chunkSizeWarningLimit: 1500 },
  test: { root: ".", include: ["web/test/**/*.test.ts"] },
});
