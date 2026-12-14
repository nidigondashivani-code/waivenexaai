/**
 * Dashboard overview, computed from the mock tables like the API computes it from the database.
 * A section the caller can't read is left out; modules without demo data yet count as zero.
 */
import type { DashboardOverview } from "@/foundation/dashboard/types";
import billing from "../data/billing.json";
import { DEMO_ORG_ID } from "../core/seed";
import type { MockModule, OrgContext } from "../router";
import { activityEntry, activityInScope } from "./activity";
import { keys } from "./apikeys";
import { score } from "./security";
import { workspacesTable } from "./workspace";

const DAY_MS = 86_400_000;
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function overview(ctx: OrgContext): DashboardOverview {
  const { db, org, organizationId } = ctx;
  const mine = <T extends { organizationId: string }>(rows: T[]) => rows.filter((r) => r.organizationId === organizationId);
  const when = <T>(permission: string, section: () => T): T | undefined => (ctx.can(permission) ? section() : undefined);

  // The seed names the demo organization's plan ("business"); the catalog id behind that name is "growth".
  const plan = billing.plans.find((p) => p.id === org.planKey || p.name.toLowerCase() === org.planKey) ?? billing.plans[0]!;
  const { limits } = plan;
  const free = plan.id === "free";
  const members = mine(db.memberships);
  const people = (status: string) => members.filter((m) => m.status === status).length;
  const consumed = organizationId === DEMO_ORG_ID ? billing.usage.current : { ai_credits: 0, voice_minutes: 0, whatsapp_messages: 0, api_calls: 0 };
  const now = new Date();

  return {
    generatedAt: now.toISOString(),
    organization: { id: org.id, name: org.name, slug: org.slug, logoUrl: org.logoUrl, createdAt: org.createdAt, planKey: plan.id, planName: plan.name },
    workspaces: when("workspace:read", () => {
      const rows = mine(workspacesTable(db));
      const archived = rows.filter((w) => w.status === "ARCHIVED").length;
      return { total: rows.length, active: rows.length - archived, archived };
    }),
    subscription: when("billing:read", () => ({
      planKey: plan.id,
      planName: plan.name,
      status: "ACTIVE",
      billingCycle: free ? null : "MONTHLY",
      renewsAt: free ? null : new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString(),
      cancelAtPeriodEnd: false,
      trialEndsAt: null,
      seats: limits.seats,
      source: free ? "free" : "subscription",
    })),
    storage: when("storage:read", () => ({ usedBytes: 0, fileCount: 0, quotaBytes: limits.storageGb === null ? null : limits.storageGb * 1024 ** 3 })),
    people: when("member:read", () => ({ active: people("ACTIVE"), invited: people("INVITED"), deactivated: people("DEACTIVATED"), seatLimit: limits.seats })),
    departments: when("department:read", () => ({ total: mine(db.departments).length })),
    teams: when("team:read", () => ({ total: mine(db.teams).length })),
    roles: when("role:read", () => ({ custom: mine(db.customRoles).length })),
    apiUsage: when("apikey:read", () => ({
      callsThisMonth: consumed.api_calls,
      activeKeys: mine(keys(db)).filter((k) => k.status === "ACTIVE").length,
      last14Days: Array.from({ length: 14 }, (_, i) => ({ date: isoDay(now.getTime() - (13 - i) * DAY_MS), count: 0, errors: 0 })),
    })),
    webhooks: when("webhook:read", () => ({
      endpoints: 0,
      activeEndpoints: 0,
      last7Days: { SUCCEEDED: 0, FAILED: 0, RETRYING: 0, PENDING: 0, total: 0 },
      successRate: null,
    })),
    integrations: when("integration:read", () => ({ connected: 0, total: 0, errored: 0 })),
    usage: when("billing:read", () => ({
      periodStart: isoDay(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
      aiCredits: consumed.ai_credits,
      voiceMinutes: consumed.voice_minutes,
      whatsappMessages: consumed.whatsapp_messages,
      apiCalls: consumed.api_calls,
      limits: { aiCredits: limits.aiCredits, voiceMinutes: limits.voiceMinutes, whatsappMessages: limits.whatsappMessages, apiCalls: limits.apiCalls },
    })),
    security: when("security:read", () => {
      const result = score(db, organizationId);
      const active = members.filter((m) => m.status === "ACTIVE");
      return {
        score: result.score,
        grade: result.score >= 90 ? "A" : result.score >= 75 ? "B" : result.score >= 60 ? "C" : result.score >= 40 ? "D" : "F",
        checks: result.factors.map((f) => ({ key: f.key, label: f.label, passed: f.passed, weight: f.weight, earned: f.earned })),
        mfaAdoption: { enabled: active.filter((m) => db.accounts.find((a) => a.id === m.userId)?.mfaEnabled).length, total: active.length },
      };
    }),
    recentActivity: when("activity:read", () =>
      [...activityInScope(db, organizationId)]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 10)
        .map((row) => activityEntry(db, row)),
    ),
  };
}

export const mockModule: MockModule = {
  name: "dashboard",
  routes: (r) => r.org.get("/dashboard/overview", overview),
};
