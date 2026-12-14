/**
 * Which backends the app talks to. Both default to "mock" so the platform runs with no server.
 *
 *   NEXT_PUBLIC_AUTH_PROVIDER = mock | api      who signs people in (lib/auth/adapters)
 *   NEXT_PUBLIC_DATA_SOURCE   = mock | api      who answers data requests (lib/api/client → lib/mock)
 *
 * "api" is services/authentication-service (JWT access token + refresh cookie). A Supabase adapter
 * plugs in next to it (lib/auth/adapters/index.ts) without changing pages or modules.
 * Mock auth only works with mock data (the mock session is not a real token).
 */
export type AuthProviderKind = "mock" | "api";
export type DataSourceKind = "mock" | "api";

const pick = <T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

export const AUTH_PROVIDER: AuthProviderKind = pick(process.env.NEXT_PUBLIC_AUTH_PROVIDER, ["mock", "api"], "mock");
export const DATA_SOURCE: DataSourceKind = pick(process.env.NEXT_PUBLIC_DATA_SOURCE, ["mock", "api"], "mock");

export const isMockAuth = AUTH_PROVIDER === "mock";
export const isMockData = DATA_SOURCE === "mock";
