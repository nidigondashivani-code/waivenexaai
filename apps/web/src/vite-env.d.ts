/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Public URL of this app (canonical links, sitemap, Open Graph). */
  readonly VITE_SITE_URL?: string;
  /** "mock" | "api": who signs people in (src/config/runtime.ts). */
  readonly VITE_AUTH_PROVIDER?: string;
  /** "mock" | "api": who answers data requests (src/config/runtime.ts). */
  readonly VITE_DATA_SOURCE?: string;
  /** Base URL of services/authentication-service, including /api/v1. */
  readonly VITE_API_URL?: string;
  /** Password of the mock demo accounts (mock auth only; inlined into the bundle). */
  readonly VITE_MOCK_PASSWORD?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
