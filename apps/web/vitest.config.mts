import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

export default defineConfig({
  plugins: [react()],
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
    css: false,
    env: { NEXT_PUBLIC_MOCK_PASSWORD: "Vitest-only-1!" },
    server: { deps: { inline: ["@wavenexa/ui-components"] } },
  },
});
