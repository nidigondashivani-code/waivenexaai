import type { MetadataRoute } from "next";
import { routes } from "@/config/routes";
import { siteConfig } from "@/lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: [routes.dashboard, routes.onboarding, routes.oauthCallback] }],
    sitemap: `${siteConfig.url}/sitemap.xml`,
    host: siteConfig.url,
  };
}
