import type { MetadataRoute } from "next";
import { featurePath, modules } from "@/config/modules";
import { routes } from "@/config/routes";
import { siteConfig } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();
  const abs = (path: string) => new URL(path, siteConfig.url).toString();
  return [
    { url: siteConfig.url, lastModified, changeFrequency: "weekly", priority: 1 },
    { url: abs(routes.features), lastModified, changeFrequency: "weekly", priority: 0.9 },
    ...modules.map((m) => ({ url: abs(featurePath(m)), lastModified, changeFrequency: "monthly" as const, priority: 0.8 })),
  ];
}
