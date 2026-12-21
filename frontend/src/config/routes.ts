/**
 * Every route the platform knows about, and the rules that decide who may see it.
 *
 * No React, no browser or Node APIs: the route guard (src/shared/controllers/router/guards.ts), layouts, navigation and tests all
 * import from here, so a redirect rule is defined exactly once.
 */

export const routes = {
  home: "/",
  features: "/features",
  feature: (slug: string) => `/features/${slug}`,

  login: "/login",
  register: "/register",
  verifyEmail: "/verify-email",
  forgotPassword: "/forgot-password",
  resetPassword: "/reset-password",
  oauthCallback: "/auth/callback",
  onboarding: "/onboarding",

  /** Public invitation acceptance: `/invite?token=…` */
  invite: "/invite",

  dashboard: "/dashboard",
  dashboardAdmin: "/dashboard/admin",
  dashboardEmployee: "/dashboard/employee",
  platformLogin: "/platform/login",
  platformDashboard: "/platform/dashboard",
  superAdminWebsite: "/platform/website",
  // Foundation platform
  organization: "/dashboard/organization",
  workspaces: "/dashboard/workspaces",
  users: "/dashboard/users",
  departments: "/dashboard/departments",
  teams: "/dashboard/teams",
  roles: "/dashboard/roles",
  permissions: "/dashboard/permissions",
  apiKeys: "/dashboard/api-keys",
  webhooks: "/dashboard/webhooks",
  integrations: "/dashboard/integrations",
  notifications: "/dashboard/notifications",
  activity: "/dashboard/activity",
  audit: "/dashboard/audit",
  storage: "/dashboard/storage",
  billing: "/dashboard/billing",
  security: "/dashboard/security",
  developer: "/dashboard/developer",
  settings: "/dashboard/settings",
  /** The signed-in person's own profile, password, 2FA and sessions. */
  account: "/dashboard/account",

  // Voice Platform
  voice: {
    root: "/dashboard/voice",
    /** A department's workspace: its agents, voices and knowledge (`?department=`). */
    sector: "/dashboard/voice/sector",
    providers: "/dashboard/voice/providers",
    library: "/dashboard/voice/library",
    profiles: "/dashboard/voice/profiles",
    agents: "/dashboard/voice/agents",
    newAgent: "/dashboard/voice/agents/new",
    agent: (id: string) => `/dashboard/voice/agents/${id}`,
    cloning: "/dashboard/voice/cloning",
    changer: "/dashboard/voice/changer",
    calls: "/dashboard/voice/calls",
    conversations: "/dashboard/voice/conversations",
    conversation: (id: string) => `/dashboard/voice/conversations/${id}`,
    recordings: "/dashboard/voice/recordings",
    analytics: "/dashboard/voice/analytics",
    knowledge: "/dashboard/voice/knowledge",
    workflow: "/dashboard/voice/workflow",
    settings: "/dashboard/voice/settings",
  },
} as const;

/** Public marketing pages. These always render in light mode, whatever the dashboard theme is. */
export const MARKETING_PREFIXES = [routes.features] as const;

/** Signed-out visitors only: signed-in users are sent on to their destination instead. */
export const GUEST_ONLY_ROUTES = [routes.login, routes.register, routes.platformLogin] as const;

/** Need a session. The onboarding wizard is protected but lives in the (auth) group for its layout. */
export const PROTECTED_PREFIXES = [routes.dashboard, routes.onboarding, routes.platformDashboard, routes.superAdminWebsite] as const;

export function matchesPrefix(pathname: string, prefix: string) {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

export const isProtectedPath = (pathname: string) => PROTECTED_PREFIXES.some((p) => matchesPrefix(pathname, p));
export const isGuestOnlyPath = (pathname: string) => GUEST_ONLY_ROUTES.some((p) => pathname === p);
export const isMarketingPath = (pathname: string) => pathname === routes.home || MARKETING_PREFIXES.some((p) => matchesPrefix(pathname, p));

/**
 * Where to go after signing in. Only same-origin relative paths are accepted (no open redirects via
 * `?next=`), and never a guest-only page, which would bounce straight back.
 */
export function safeNext(next: string | null | undefined, fallback: string = routes.dashboard): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (/[\\\x00-\x1f]/.test(next)) return fallback;
  const url = new URL(next, "https://local.invalid");
  if (url.pathname.startsWith("//") || isGuestOnlyPath(url.pathname.toLowerCase().replace(/\/+$/, ""))) return fallback;
  return url.pathname + url.search + url.hash;
}

/** `/login`, remembering where the visitor was headed. */
export function loginUrl(next?: string | null) {
  return next && next !== routes.dashboard ? `${routes.login}?next=${encodeURIComponent(next)}` : routes.login;
}
