import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // `npm run lint` covers the whole monorepo with its own config.
  eslint: { ignoreDuringBuilds: true },
  // Lets a test build (NEXT_DIST_DIR=.next-e2e) run next to a `next dev` server without sharing .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Self-contained server bundle for the Docker image (apps/web/Dockerfile).
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),
  transpilePackages: ["@wavenexa/ui-components"],
  // Each page ships only the design-system components it uses. Next assumes an optimised package never changes and
  // remembers its export list, so a component added to ours later would be `undefined`. Hence: production builds
  // only, and (in `webpack` below) a build cache that resets when the list changes.
  experimental: { optimizePackageImports: process.env.NODE_ENV === "production" ? ["@wavenexa/ui-components"] : [] },
  webpack(config: { cache?: boolean | { version?: string } }) {
    if (typeof config.cache === "object") {
      const exportList = readFileSync(path.join(__dirname, "../../packages/ui-components/src/index.ts"));
      config.cache.version = `${config.cache.version ?? ""}|${createHash("sha256").update(exportList).digest("hex")}`;
    }
    return config;
  },
  async rewrites() {
    const foundation = (process.env.KNOWLEDGE_API_ORIGIN || process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000/api/v1").replace(/\/$/, "");
    return [{ source: "/api/knowledge/:path*", destination: `${foundation}/knowledge/:path*` }];
  },
  async redirects() {
    return [
      // Routes from the separate auth portal, before the platform became one app.
      { source: "/account", destination: "/dashboard/account", permanent: true },
      { source: "/onboarding/organization", destination: "/onboarding", permanent: true },
      { source: "/onboarding/workspace", destination: "/onboarding", permanent: true },
    ];
  },
};

export default nextConfig;
