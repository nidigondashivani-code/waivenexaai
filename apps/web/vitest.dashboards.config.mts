import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

/** Renders every dashboard page and tab as each demo account on the mock backend (tests/dashboards.smoke.test.tsx). */
export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src/", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.smoke.test.tsx"],
    css: false,
    testTimeout: 60_000,
    server: { deps: { inline: ["@wavenexa/ui-components"] } },
  },
});
