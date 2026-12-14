/**
 * Mock dashboard overview (`GET /organizations/:orgId/dashboard/overview`), mirroring
 * services/authentication-service/src/foundation/dashboard: one payload for every widget, with the
 * sections the caller can't read removed.
 *
 * Every number is computed from the live mock tables (memberships, departments, teams, roles,
 * activity, workspaces, files, subscription + metered usage, API keys + daily usage, webhooks +
 * deliveries, security settings, blocked IPs, integrations), so the dashboard reflects what the
 * user just did elsewhere in the app.
 */
import type { DailyPoint, DashboardOverview, SecurityCheck } from "@/foundation/dashboard/types";
import type { MockModule, Router } from "../router";
import type { MockDb } from "../core/tables";
import { activityEntry, activityInScope } from "./activity";
import { keys as apiKeysTable, keyStatus, usageRows as apiKeyUsageTable } from "./apikeys";
import { currentSubscription, getPlan, meteredTotals, planLimits } from "./billing";
import { blockedIps, securitySettings } from "./security";
import { filesTable } from "./storage";
import { deliveries as deliveriesTable, webhooks as webhooksTable } from "./webhooks";
import { workspacesTable } from "./workspace";
import { PROVIDERS } from "./integrations";

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const utcToday = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate()));
};
const monthStart = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1));
};

/** Integrations are read by name: their module may store them with a loose shape. */
function integrationRows(db: MockDb, organizationId: string): { status: string }[] {
  const v = db.integrations;
  if (!Array.isArray(v)) return [];
  return (v as Record<string, unknown>[]).filter((r) => r?.organizationId === organizationId).map((r) => ({ status: String(r.status ?? "").toUpperCase() }));
}

/* ── sections ────────────────────────────────────────────────────────── */

function subscriptionSection(db: MockDb, organizationId: string) {
  const sub = currentSubscription(db, organizationId);
  const planKey = sub.planKey;
  const planName = getPlan(planKey)?.name ?? planKey;
  return {
    planKey,
    planName,
    limits: planLimits(planKey),
    subscription: {
      planKey,
      planName,
      status: sub.status,
      billingCycle: sub.billingCycle,
      renewsAt: sub.cancelAtPeriodEnd || sub.status === "CANCELED" ? null : sub.currentPeriodEnd,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      trialEndsAt: sub.trialEndsAt,
      seats: sub.seats,
      source: "subscription" as const,
    },
  };
}

/** Daily requests across the organization's API keys for the last 14 days (UTC), zero-filled. */
function apiUsageSection(db: MockDb, organizationId: string) {
  const start = new Date(utcToday().getTime() - 13 * DAY);
  const keys = apiKeysTable(db).filter((k) => k.organizationId === organizationId);
  const ids = new Set(keys.map((k) => k.id));
  const byDay = new Map<string, { count: number; errors: number }>();
  for (const u of apiKeyUsageTable(db)) {
    if (!ids.has(u.apiKeyId) || u.date < isoDay(start)) continue;
    const cur = byDay.get(u.date) ?? { count: 0, errors: 0 };
    byDay.set(u.date, { count: cur.count + u.count, errors: cur.errors + u.errors });
  }
  const last14Days: DailyPoint[] = Array.from({ length: 14 }, (_, i) => {
    const date = isoDay(new Date(start.getTime() + i * DAY));
    return { date, ...(byDay.get(date) ?? { count: 0, errors: 0 }) };
  });
  return { last14Days, activeKeys: keys.filter((k) => keyStatus(k) === "ACTIVE").length };
}

function webhookSection(db: MockDb, organizationId: string) {
  const since = Date.now() - 7 * DAY;
  const endpoints = webhooksTable(db).filter((w) => w.organizationId === organizationId);
  const recent = deliveriesTable(db).filter((d) => d.organizationId === organizationId && Date.parse(d.createdAt) >= since);
  const n = (s: string) => recent.filter((d) => d.status === s).length;
  const last7Days = { SUCCEEDED: n("SUCCEEDED"), FAILED: n("FAILED"), RETRYING: n("RETRYING"), PENDING: n("PENDING"), total: 0 };
  last7Days.total = last7Days.SUCCEEDED + last7Days.FAILED + last7Days.RETRYING + last7Days.PENDING;
  const finished = last7Days.SUCCEEDED + last7Days.FAILED;
  return {
    endpoints: endpoints.length,
    activeEndpoints: endpoints.filter((w) => w.status === "ACTIVE").length,
    last7Days,
    successRate: finished ? Math.round((last7Days.SUCCEEDED / finished) * 1000) / 10 : null,
  };
}

/** Posture score from the organization's own policies (copy of services/…/dashboard/security-score.ts). */
function securitySection(db: MockDb, organizationId: string) {
  const s = securitySettings(db, organizationId);
  const blocked = blockedIps(db).filter((b) => b.organizationId === organizationId).length;
  const active = db.memberships.filter((m) => m.organizationId === organizationId && m.status === "ACTIVE");
  const mfa = active.filter((m) => db.accounts.find((a) => a.id === m.userId)?.mfaEnabled).length;
  const adoption = active.length ? mfa / active.length : 0;
  const complexity = [s.passwordRequireUpper, s.passwordRequireLower, s.passwordRequireNumber, s.passwordRequireSymbol].filter(Boolean).length;
  const check = (key: string, label: string, weight: number, ratio: number): SecurityCheck => {
    const r = Math.max(0, Math.min(1, ratio));
    return { key, label, weight, earned: Math.round(weight * r), passed: r >= 1 };
  };
  const checks = [
    check("require_2fa", "Two-factor authentication required for all members", 20, s.require2fa ? 1 : 0),
    check("mfa_adoption", "Members using two-factor authentication", 20, s.require2fa ? 1 : adoption),
    check("password_length", "Passwords of at least 12 characters", 10, s.passwordMinLength >= 12 ? 1 : s.passwordMinLength / 12),
    check("password_complexity", "Password complexity (3+ character classes)", 10, complexity >= 3 ? 1 : complexity / 3),
    check("session_timeout", "Idle session timeout configured", 10, s.sessionTimeoutMinutes ? 1 : 0),
    check("network", "IP allowlist or block list in place", 10, s.ipAllowlist.length > 0 || blocked > 0 ? 1 : 0),
    check("domains", "Sign-ups restricted to company email domains", 10, s.allowedDomains.length > 0 ? 1 : 0),
    check("sso", "Single sign-on enabled", 10, s.ssoEnabled ? 1 : 0),
  ];
  const score = checks.reduce((t, c) => t + c.earned, 0);
  const grade = score >= 90 ? "A" : score >= 75 ? "B" : score >= 60 ? "C" : score >= 40 ? "D" : "F";
  return { score, grade: grade as "A" | "B" | "C" | "D" | "F", checks, mfaAdoption: { enabled: mfa, total: active.length } };
}

export function computeOverview(db: MockDb, organizationId: string): DashboardOverview {
  const org = db.organizations.find((o) => o.id === organizationId)!;
  const { planKey, planName, limits, subscription } = subscriptionSection(db, organizationId);
  const branding = (db.orgBranding as Record<string, { logoUrl?: string | null }> | undefined)?.[organizationId];

  const ws = workspacesTable(db).filter((w) => w.organizationId === organizationId);
  const files = filesTable(db).filter((f) => f.organizationId === organizationId);
  const members = db.memberships.filter((m) => m.organizationId === organizationId);
  const count = (s: string) => members.filter((m) => m.status === s).length;
  const metered = meteredTotals(db, organizationId);
  const integ = integrationRows(db, organizationId);
  const seededAt = Date.parse(db.seededAt);

  return {
    generatedAt: new Date().toISOString(),
    organization: { id: org.id, name: org.name, slug: org.slug, logoUrl: branding?.logoUrl ?? org.logoUrl, createdAt: org.createdAt, planKey, planName },
    workspaces: { total: ws.length, active: ws.filter((w) => w.status === "ACTIVE").length, archived: ws.filter((w) => w.status === "ARCHIVED").length },
    subscription,
    storage: { usedBytes: files.reduce((t, f) => t + f.size, 0), fileCount: files.length, quotaBytes: limits.storageGb === null ? null : limits.storageGb * 1024 ** 3 },
    people: { active: count("ACTIVE"), invited: count("INVITED"), deactivated: count("DEACTIVATED"), seatLimit: limits.seats },
    departments: { total: db.departments.filter((d) => d.organizationId === organizationId).length },
    teams: { total: db.teams.filter((t) => t.organizationId === organizationId).length },
    roles: { custom: db.customRoles.filter((r) => r.organizationId === organizationId).length },
    apiUsage: { ...apiUsageSection(db, organizationId), callsThisMonth: metered.api_calls },
    webhooks: webhookSection(db, organizationId),
    integrations: { connected: integ.filter((i) => i.status === "CONNECTED").length, errored: integ.filter((i) => i.status === "ERROR").length, total: PROVIDERS.length },
    usage: {
      periodStart: isoDay(monthStart()),
      aiCredits: metered.ai_credits,
      voiceMinutes: metered.voice_minutes,
      whatsappMessages: metered.whatsapp_messages,
      apiCalls: metered.api_calls,
      limits: { aiCredits: limits.aiCredits, voiceMinutes: limits.voiceMinutes, whatsappMessages: limits.whatsappMessages, apiCalls: limits.apiCalls },
    },
    security: securitySection(db, organizationId),
    recentActivity: activityInScope(db, organizationId)
      .slice(0, 10)
      .map((row) => activityEntry(db, row)),
    system: {
      database: { status: "up", latencyMs: 2 + Math.floor(Math.random() * 9) },
      redis: "up",
      // "Server" uptime: since the mock database was seeded, plus the deploy before it.
      uptimeSeconds: Math.round((Date.now() - (Number.isFinite(seededAt) ? seededAt : Date.now())) / 1000) + 9 * 86_400 + 4 * 3_600,
      version: "1.0.0",
      nodeVersion: "v22.12.0",
    },
  };
}

/** Which permission reveals which section (sections the caller can't read are removed). */
const SECTION_PERMISSIONS: Record<Exclude<keyof DashboardOverview, "generatedAt" | "organization">, string[]> = {
  workspaces: ["workspace:read"],
  subscription: ["billing:read"],
  storage: ["storage:read"],
  people: ["member:read"],
  departments: ["department:read"],
  teams: ["team:read"],
  roles: ["role:read"],
  apiUsage: ["apikey:read"],
  webhooks: ["webhook:read"],
  integrations: ["integration:read"],
  usage: ["billing:read"],
  security: ["security:read"],
  recentActivity: ["activity:read"],
  system: ["settings:read"],
};

function routes(r: Router) {
  r.org.get(
    "/dashboard/overview",
    (ctx) => {
      const full = computeOverview(ctx.db, ctx.organizationId);
      const visible: DashboardOverview = { generatedAt: full.generatedAt, organization: full.organization };
      for (const [section, required] of Object.entries(SECTION_PERMISSIONS) as [keyof typeof SECTION_PERMISSIONS, string[]][]) {
        if (full[section] !== undefined && ctx.can(...required)) (visible as unknown as Record<string, unknown>)[section] = full[section];
      }
      return visible;
    },
    { permission: "org:read" },
  );
}

const mockModule: MockModule = {
  name: "dashboard",
  routes,
};

export { mockModule as module };
