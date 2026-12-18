import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src/", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
    // The every-dashboard smoke test takes minutes: run it with `npm run test:dashboards`.
    exclude: ["**/node_modules/**", "tests/**/*.smoke.test.tsx"],
    css: false,
    env: { VITE_AUTH_PROVIDER: "mock", VITE_DATA_SOURCE: "mock", VITE_MOCK_PASSWORD: "Vitest-only-1!" },
    server: { deps: { inline: ["@wavenexa/ui"] } },
  },
});
