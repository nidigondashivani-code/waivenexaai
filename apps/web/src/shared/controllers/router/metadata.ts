/**
 * Page metadata (title, description, robots, canonical, Open Graph, Twitter) declared per route in
 * `handle.meta`, resolved from the root route down to the page the same way the previous
 * framework resolved layout and page metadata:
 *
 * - `title` as a string is put into the nearest ancestor's `title.template`; `{ default, template }`
 *   gives children a fallback title and a template; a route's own template applies to its children only.
 * - Every other key is replaced as a whole by a deeper route that sets it.
 * - Relative canonical and Open Graph URLs are made absolute against `metadataBase`.
 *
 * No React or DOM here, so the build (index.html defaults) and tests can use it.
 */

export type MetaTitle = string | { default: string; template?: string };

export interface Metadata {
  metadataBase?: string;
  title?: MetaTitle;
  description?: string;
  keywords?: readonly string[];
  applicationName?: string;
  robots?: { index?: boolean; follow?: boolean };
  /** Canonical URL (relative to metadataBase). */
  canonical?: string;
  openGraph?: { type?: string; siteName?: string; url?: string; title?: string; description?: string };
  twitter?: { card?: string; title?: string; description?: string };
}

/** What a route declares in `handle.meta`: fixed, or computed from the URL's dynamic segments. */
export type RouteMeta = Metadata | ((params: Record<string, string | undefined>) => Metadata | undefined);

export interface ResolvedMetadata {
  title: string;
  description?: string;
  keywords?: string;
  applicationName?: string;
  robots?: string;
  canonical?: string;
  openGraph?: Metadata["openGraph"];
  twitter?: Metadata["twitter"];
}

const fill = (template: string | null, title: string) => (template ? template.replace(/%s/g, title) : title);

function absolute(url: string | undefined, base: string | undefined) {
  if (!url) return undefined;
  try {
    return base ? new URL(url, base).toString() : url;
  } catch {
    return url;
  }
}

function robotsContent(r: Metadata["robots"]) {
  if (!r) return undefined;
  const parts: string[] = [];
  if (r.index !== undefined) parts.push(r.index ? "index" : "noindex");
  if (r.follow !== undefined) parts.push(r.follow ? "follow" : "nofollow");
  return parts.length ? parts.join(", ") : undefined;
}

/** Merges the metadata of the matched routes, root first. */
export function resolveMetadata(chain: readonly (Metadata | undefined)[]): ResolvedMetadata {
  let template: string | null = null;
  let title = "";
  const merged: Metadata = {};
  for (const meta of chain) {
    if (!meta) continue;
    if (meta.title !== undefined) {
      title = typeof meta.title === "string" ? fill(template, meta.title) : fill(template, meta.title.default);
      if (typeof meta.title !== "string" && meta.title.template) template = meta.title.template;
    }
    const { title: _title, ...rest } = meta;
    Object.assign(merged, rest);
  }
  const base = merged.metadataBase;
  return {
    title,
    description: merged.description,
    keywords: merged.keywords?.join(","),
    applicationName: merged.applicationName,
    robots: robotsContent(merged.robots),
    canonical: absolute(merged.canonical, base),
    openGraph: merged.openGraph && { ...merged.openGraph, url: absolute(merged.openGraph.url, base) },
    // Like before: a Twitter card without its own title/description takes the Open Graph ones.
    twitter: merged.twitter && {
      ...merged.twitter,
      title: merged.twitter.title ?? merged.openGraph?.title,
      description: merged.twitter.description ?? merged.openGraph?.description,
    },
  };
}

/** The `<head>` tags for resolved metadata, keyed by selector (used for index.html and at runtime). */
export function metadataTags(m: ResolvedMetadata): { selector: string; tag: "meta" | "link"; attrs: Record<string, string> }[] {
  const tags: { selector: string; tag: "meta" | "link"; attrs: Record<string, string> }[] = [];
  const name = (n: string, content?: string) => content !== undefined && tags.push({ selector: `meta[name="${n}"]`, tag: "meta", attrs: { name: n, content } });
  const prop = (p: string, content?: string) => content !== undefined && tags.push({ selector: `meta[property="${p}"]`, tag: "meta", attrs: { property: p, content } });
  name("description", m.description);
  name("application-name", m.applicationName);
  name("keywords", m.keywords);
  name("robots", m.robots);
  if (m.canonical) tags.push({ selector: 'link[rel="canonical"]', tag: "link", attrs: { rel: "canonical", href: m.canonical } });
  prop("og:title", m.openGraph?.title);
  prop("og:description", m.openGraph?.description);
  prop("og:url", m.openGraph?.url);
  prop("og:site_name", m.openGraph?.siteName);
  prop("og:type", m.openGraph?.type);
  name("twitter:card", m.twitter?.card);
  name("twitter:title", m.twitter?.title);
  name("twitter:description", m.twitter?.description);
  return tags;
}

/** Every selector metadataTags can produce, so tags a page no longer has can be removed. */
export const MANAGED_SELECTORS = [
  'meta[name="description"]',
  'meta[name="application-name"]',
  'meta[name="keywords"]',
  'meta[name="robots"]',
  'link[rel="canonical"]',
  'meta[property="og:title"]',
  'meta[property="og:description"]',
  'meta[property="og:url"]',
  'meta[property="og:site_name"]',
  'meta[property="og:type"]',
  'meta[name="twitter:card"]',
  'meta[name="twitter:title"]',
  'meta[name="twitter:description"]',
] as const;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Static HTML for index.html: what crawlers and link previews that don't run JavaScript see. */
export function metadataHtml(m: ResolvedMetadata): string {
  const lines = [`<title>${escape(m.title)}</title>`];
  for (const t of metadataTags(m)) {
    lines.push(`<${t.tag} ${Object.entries(t.attrs).map(([k, v]) => `${k}="${escape(v)}"`).join(" ")} />`);
  }
  return lines.join("\n    ");
}
