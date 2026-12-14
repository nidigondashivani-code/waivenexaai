import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Lets a test build (NEXT_DIST_DIR=.next-e2e) run next to a `next dev` server without sharing .next.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Self-contained server bundle for the Docker image (apps/web/Dockerfile).
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),
  transpilePackages: ["@wavenexa/ui-components"],
  // Tree-shake the design-system barrel so each page ships only the components it uses.
  experimental: { optimizePackageImports: ["@wavenexa/ui-components"] },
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
