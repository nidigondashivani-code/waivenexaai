import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig, runnerImport, type Plugin } from "vite";

const root = fileURLToPath(new URL("./", import.meta.url));
const src = fileURLToPath(new URL("./src/", import.meta.url));
const alias = { "@": src };

type Seo = typeof import("./src/config/seo");

/**
 * SEO files from src/config/seo.ts: the default <head> tags in index.html (for crawlers and link previews
 * that don't run JavaScript), and robots.txt + sitemap.xml, served in development and written to
 * dist/ by the build.
 */
function seo(): Plugin {
  let mode = "production";
  let seoModule: Promise<Seo> | undefined;
  // src/config/seo.ts uses the "@/" alias and import.meta.env, so it is loaded through Vite rather than Node.
  const load = () =>
    (seoModule ??= runnerImport<Seo>("./src/config/seo.ts", { configFile: false, root, mode, resolve: { alias }, logLevel: "error" }).then((r) => r.module));
  const files = (s: Seo) => ({ "robots.txt": { type: "text/plain", body: s.robotsTxt() }, "sitemap.xml": { type: "application/xml", body: s.sitemapXml() } });

  return {
    name: "gavox:seo",
    configResolved(config) {
      mode = config.mode;
    },
    async transformIndexHtml(html, { bundle }) {
      const font = Object.keys(bundle ?? {}).find((file) => /\/manrope-latin-wght-normal-.*\.woff2$/.test(file));
      const preload = font ? `<link rel="preload" href="/${font}" as="font" type="font/woff2" crossorigin />` : "";
      return html.replace("<!--app-head-->", preload + (await load()).defaultHeadHtml());
    },
    configureServer(server) {
      server.watcher.on("change", (file) => {
        if (/[\\/]config[\\/](branding|site|seo)\.ts$/.test(file)) seoModule = undefined;
      });
      server.middlewares.use((req, res, next) => {
        const name = req.url?.split("?")[0]?.slice(1);
        if (name !== "robots.txt" && name !== "sitemap.xml") return next();
        load()
          .then((s) => {
            const file = files(s)[name];
            res.setHeader("content-type", file.type);
            res.end(file.body);
          })
          .catch(next);
      });
    },
    async generateBundle() {
      const s = await load();
      for (const [fileName, file] of Object.entries(files(s))) this.emitFile({ type: "asset", fileName, source: file.body });
    },
  };
}

export default defineConfig({
  plugins: [react(), seo()],
  // Bundle the linked UI barrel in dev to avoid a separate request for every re-export.
  optimizeDeps: { include: ["@wavenexa/ui", "@wavenexa/ui/icons"] },
  resolve: { alias },
  server: { port: 3000, strictPort: true, proxy: { "/api/v1": process.env.API_PROXY_TARGET || "http://localhost:4000" } },
  preview: { port: 3000, strictPort: true },
  build: {
    outDir: "dist",
    sourcemap: false,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "lucide", test: /[\\/]lucide-react[\\/]/ },
            // Keep common runtime dependencies together across route transitions.
            { name: "react-runtime", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/, includeDependenciesRecursively: false },
            { name: "query", test: /[\\/]@tanstack[\\/](query-core|react-query)[\\/]/, includeDependenciesRecursively: false },
            { name: "motion", test: /[\\/]node_modules[\\/](framer-motion|motion-dom|motion-utils)[\\/]/, includeDependenciesRecursively: false },
          ],
        },
      },
    },
  },
});
