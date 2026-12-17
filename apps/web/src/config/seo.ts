/**
 * Site-wide SEO: the default metadata every page starts from, and the static files the build writes
 * next to index.html (robots.txt, sitemap.xml). The router (src/controllers/routes/index.tsx) and the Vite build
 * (vite.config.ts) both read this file, so the defaults are defined once. No React, no DOM.
 */
import { featurePath, modules } from "@/config/modules";
import { routes } from "@/config/routes";
import { metadataHtml, resolveMetadata, type Metadata } from "@/shared/controllers/router/metadata";
import { siteConfig } from "@/config/site";

export const rootMetadata: Metadata = {
  metadataBase: siteConfig.url,
  title: { default: siteConfig.title, template: `%s · ${siteConfig.name}` },
  description: siteConfig.description,
  keywords: [...siteConfig.keywords],
  applicationName: siteConfig.name,
  openGraph: { type: "website", siteName: siteConfig.name, title: siteConfig.title, description: siteConfig.description },
  twitter: { card: "summary_large_image", title: siteConfig.title, description: siteConfig.description },
  robots: { index: true, follow: true },
};

/** Social preview image (public/opengraph-image.png, 1200×630). */
export const OG_IMAGE = { path: "/opengraph-image.png", width: 1200, height: 630, type: "image/png", alt: siteConfig.title } as const;

const abs = (path: string) => new URL(path, siteConfig.url).toString();
const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The default <head> tags of index.html (title, description, Open Graph, Twitter, social image). */
export function defaultHeadHtml(): string {
  const image = abs(OG_IMAGE.path);
  return [
    metadataHtml(resolveMetadata([rootMetadata])),
    `<meta property="og:image" content="${escape(image)}" />`,
    `<meta property="og:image:alt" content="${escape(OG_IMAGE.alt)}" />`,
    `<meta property="og:image:type" content="${OG_IMAGE.type}" />`,
    `<meta property="og:image:width" content="${OG_IMAGE.width}" />`,
    `<meta property="og:image:height" content="${OG_IMAGE.height}" />`,
    `<meta name="twitter:image" content="${escape(image)}" />`,
  ].join("\n    ");
}

export function robotsTxt(): string {
  const disallow = [routes.dashboard, routes.onboarding, routes.oauthCallback];
  return ["User-Agent: *", "Allow: /", ...disallow.map((p) => `Disallow: ${p}`), "", `Host: ${siteConfig.url}`, `Sitemap: ${siteConfig.url}/sitemap.xml`, ""].join("\n");
}

export function sitemapXml(lastModified = new Date()): string {
  const entries = [
    { url: siteConfig.url, changeFrequency: "weekly", priority: 1 },
    { url: abs(routes.features), changeFrequency: "weekly", priority: 0.9 },
    ...modules.map((m) => ({ url: abs(featurePath(m)), changeFrequency: "monthly", priority: 0.8 })),
  ];
  const lastmod = lastModified.toISOString();
  const urls = entries.map(
    (e) => `<url>\n<loc>${escape(e.url)}</loc>\n<lastmod>${lastmod}</lastmod>\n<changefreq>${e.changeFrequency}</changefreq>\n<priority>${e.priority}</priority>\n</url>`,
  );
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
}
