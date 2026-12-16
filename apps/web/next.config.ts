import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

/** Modules that had a placeholder dashboard page; until they are built, their old URLs open the feature page. */
const UNBUILT_MODULES = [
  ["agents", "ai-agents"],
  ["whatsapp", "whatsapp-ai"],
  ["crm", "crm"],
  ["analytics", "analytics"],
  ["workflows", "workflow-automation"],
] as const;

export default function config(phase: string): NextConfig {
  return {
    reactStrictMode: true,
    poweredByHeader: false,
    // `next dev` and `next build`/`next start` use separate folders, so a running dev server can never
    // overwrite the production build (which makes `next start` serve stale pages, 404s and missing chunks).
    // NEXT_DIST_DIR overrides both, e.g. for a test build next to a dev server.
    distDir: process.env.NEXT_DIST_DIR || (phase === PHASE_DEVELOPMENT_SERVER ? ".next-dev" : ".next"),
    transpilePackages: ["@wavenexa/ui-components"],
    // Tree-shake barrel imports so each page ships only the components and icons it uses.
    experimental: { optimizePackageImports: ["@wavenexa/ui-components", "lucide-react", "framer-motion"] },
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
        // Not permanent: these dashboards come back once the modules are built.
        ...UNBUILT_MODULES.map(([id, slug]) => ({ source: `/dashboard/${id}/:path*`, destination: `/features/${slug}`, permanent: false })),
      ];
    },
  };
}
