/**
 * Which backends the app talks to. Mock mode requires explicit opt-in.
 *
 *   VITE_AUTH_PROVIDER = mock | api      who signs people in (src/services/auth/adapters)
 *   VITE_DATA_SOURCE   = mock | api      who answers data requests (src/services/api/client → src/services/mock)
 *
 * "api" is backend (JWT access token + refresh cookie). A Supabase adapter
 * plugs in next to it (src/services/auth/adapters/index.ts) without changing pages or modules.
 * Mock auth only works with mock data (the mock session is not a real token).
 */
export type AuthProviderKind = "mock" | "api";
export type DataSourceKind = "mock" | "api";

const pick = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

export const AUTH_PROVIDER: AuthProviderKind = pick(import.meta.env.VITE_AUTH_PROVIDER, ["mock", "api"], "api");
export const DATA_SOURCE: DataSourceKind = pick(import.meta.env.VITE_DATA_SOURCE, ["mock", "api"], "api");

export const isMockAuth = AUTH_PROVIDER === "mock";
export const isMockData = DATA_SOURCE === "mock";

/** Base URL of backend, including /api/v1 (no trailing slash). */
export const API_URL = apiUrl(import.meta.env.VITE_API_URL);

/** A bare origin (https://api.example.com) gets the /api/v1 prefix every route lives under. */
function apiUrl(value: string | undefined): string {
  const url = (value?.trim() || "/api/v1").replace(/\/+$/, "");
  return /^https?:\/\/[^/]+$/i.test(url) ? `${url}/api/v1` : url;
}
