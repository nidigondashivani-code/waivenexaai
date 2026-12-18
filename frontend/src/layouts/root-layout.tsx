import { Outlet, ScrollRestoration } from "react-router";
import { Providers } from "@/controllers/providers/app-providers";
import { DocumentMeta } from "@/shared/controllers/router/document-meta";

/**
 * Root of the whole platform: marketing site, authentication and dashboard share this shell.
 * Fonts, global CSS, the skip link and the default <head> tags are in index.html / src/main.tsx.
 */
export function RootLayout() {
  return (
    <Providers>
      <Outlet />
      <DocumentMeta />
      {/* Scrolls to the top (or the #hash) on navigation and restores the position on back/forward. */}
      <ScrollRestoration />
    </Providers>
  );
}
