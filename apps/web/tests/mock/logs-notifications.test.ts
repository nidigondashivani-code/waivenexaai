import { DEMO_PASSWORD } from "@/services/auth/demo-accounts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Paginated } from "@/shared/models/types";
import type { ActivityDetail, ActivityEntry, ActivityFacets } from "@/modules/foundation/activity/models/types";
import type { AuditDetail, AuditEntry, AuditFacets } from "@/modules/foundation/audit/models/types";
import type { NotificationItem, NotificationPreferences } from "@/modules/notifications/models/types";
import type { DashboardOverview } from "@/modules/dashboard/models/types";
import type { SearchResult } from "@/views/layouts/dashboard/header/command-palette";
import { mockDownload } from "@/services/mock";
import { signIn } from "@/services/mock/auth";
import { getDb } from "@/services/mock/db";
import { call, failure, ORG, signInAs } from "./helpers";

/** Runs a CSV export through mockDownload and returns the file's text. */
async function download(path: string): Promise<string> {
  let blob: Blob | null = null;
  const create = vi.fn((b: Blob) => ((blob = b), "blob:mock"));
  Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  await mockDownload(path, "export.csv");
  expect(blob).not.toBeNull();
  return (blob as unknown as Blob).text();
}

afterEach(() => vi.restoreAllMocks());

describe("mock activity logs", () => {
  beforeEach(() => signInAs("admin"));

  it("lists ~300 seeded entries newest first, including members' sign-ins", async () => {
    const page = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?page=1&pageSize=25&order=desc`);
    expect(page.total).toBeGreaterThanOrEqual(290);
    expect(page.items).toHaveLength(25);
    const dates = page.items.map((e) => e.createdAt);
    expect([...dates].sort().reverse()).toEqual(dates);
    const all = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?pageSize=100&category=AUTH`);
    expect(all.items.some((e) => e.scope === "account" && e.action === "auth.login")).toBe(true);
    expect(all.items.every((e) => e.category === "AUTH")).toBe(true);
  });

  it("filters by action prefix, actor, date range and search, and covers every category", async () => {
    for (const category of ["AUTH", "USER", "ORGANIZATION", "API", "SYSTEM", "SECURITY"]) {
      const p = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?category=${category}`);
      expect(p.total, category).toBeGreaterThan(0);
    }
    const api = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?action=api.request&pageSize=100`);
    expect(api.total).toBeGreaterThan(0);
    expect(api.items.every((e) => e.actor.type === "api_key" && e.actor.apiKeyId)).toBe(true);

    const prefix = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?action=user.&pageSize=100`);
    expect(prefix.items.every((e) => e.action.startsWith("user."))).toBe(true);

    const mine = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?actorUserId=usr_priya&pageSize=100`);
    expect(mine.total).toBeGreaterThan(0);
    expect(mine.items.every((e) => e.actor.user?.id === "usr_priya")).toBe(true);

    const today = new Date().toISOString().slice(0, 10);
    const range = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?from=${today}&to=${today}`);
    expect(range.items.every((e) => e.createdAt.startsWith(today))).toBe(true);
    expect((await failure(call("GET", `${ORG}/activity?from=2025-02-01&to=2025-01-01`))).code).toBe("INVALID_DATE_RANGE");

    const search = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?search=webhook`);
    expect(search.total).toBeGreaterThan(0);
  });

  it("serves facets and details", async () => {
    const facets = await call<ActivityFacets>("GET", `${ORG}/activity/facets`);
    expect(facets.categories.map((c) => c.value)).toEqual(["AUTH", "USER", "ORGANIZATION", "API", "SYSTEM", "SECURITY"]);
    expect(facets.actions.find((a) => a.value === "auth.logout")?.category).toBe("AUTH");
    const page = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?pageSize=1`);
    const detail = await call<ActivityDetail>("GET", `${ORG}/activity/${page.items[0]!.id}`);
    expect(detail.id).toBe(page.items[0]!.id);
    expect(detail).toHaveProperty("metadata");
    expect((await failure(call("GET", `${ORG}/activity/act_nope`))).code).toBe("ACTIVITY_NOT_FOUND");
  });

  it("exports CSV and records the export", async () => {
    const csv = await download(`${ORG}/activity/export?category=AUTH`);
    expect(csv.split("\n")[0]).toBe("Time (UTC),Category,Action,Actor,Actor email,Description,Target type,Target id,IP,Browser");
    expect(csv.split("\n").length).toBeGreaterThan(20);
    const latest = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?pageSize=1`);
    expect(latest.items[0]?.action).toBe("activity.exported");
  });

  it("denies employees (no activity:read) and managers the export", async () => {
    signInAs("employee");
    expect((await failure(call("GET", `${ORG}/activity`))).status).toBe(403);
    signInAs("manager");
    await call("GET", `${ORG}/activity`);
    expect((await failure(call("GET", `${ORG}/activity/export`))).status).toBe(403);
  });
});

describe("mock audit logs", () => {
  beforeEach(() => signInAs("admin"));

  it("lists ~150 changes with filters and facets", async () => {
    const page = await call<Paginated<AuditEntry>>("GET", `${ORG}/audit?pageSize=25&order=desc`);
    expect(page.total).toBeGreaterThanOrEqual(150);
    const facets = await call<AuditFacets>("GET", `${ORG}/audit/facets`);
    for (const m of ["Users", "Departments", "Teams", "Roles", "Permissions", "Organization", "Workspaces", "API Keys", "Webhooks", "Security", "Billing", "Settings"]) {
      expect(facets.modules, m).toContain(m);
    }
    expect(facets.actions).toEqual(["CREATE", "UPDATE", "DELETE"]);

    const users = await call<Paginated<AuditEntry>>("GET", `${ORG}/audit?module=Users&action=UPDATE&pageSize=100`);
    expect(users.total).toBeGreaterThan(0);
    expect(users.items.every((e) => e.module === "Users" && e.action === "UPDATE" && e.changedFields.length > 0)).toBe(true);

    const entity = users.items[0]!;
    const byEntity = await call<Paginated<AuditEntry>>("GET", `${ORG}/audit?entityId=${entity.entityId}`);
    expect(byEntity.items.every((e) => e.entityId === entity.entityId)).toBe(true);
    const byRequest = await call<Paginated<AuditEntry>>("GET", `${ORG}/audit?search=${entity.requestId}`);
    expect(byRequest.items.map((e) => e.id)).toContain(entity.id);
  });

  it("returns old and new values in the detail", async () => {
    const page = await call<Paginated<AuditEntry>>("GET", `${ORG}/audit?action=UPDATE&pageSize=1`);
    const detail = await call<AuditDetail>("GET", `${ORG}/audit/${page.items[0]!.id}`);
    expect(detail.oldValue).not.toBeNull();
    expect(detail.newValue).not.toBeNull();
    const created = await call<Paginated<AuditEntry>>("GET", `${ORG}/audit?action=CREATE&pageSize=1`);
    const c = await call<AuditDetail>("GET", `${ORG}/audit/${created.items[0]!.id}`);
    expect(c.oldValue).toBeNull();
    expect((await failure(call("GET", `${ORG}/audit/aud_nope`))).code).toBe("AUDIT_NOT_FOUND");
  });

  it("exports CSV with values", async () => {
    const csv = await download(`${ORG}/audit/export?module=Security`);
    expect(csv.startsWith("Time (UTC),Module,Action,Entity type,Entity id,Changed fields,Old value,New value")).toBe(true);
    const latest = await call<Paginated<ActivityEntry>>("GET", `${ORG}/activity?pageSize=1`);
    expect(latest.items[0]?.action).toBe("audit.exported");
  });

  it("denies employees and managers", async () => {
    signInAs("employee");
    expect((await failure(call("GET", `${ORG}/audit`))).status).toBe(403);
    signInAs("manager");
    expect((await failure(call("GET", `${ORG}/audit/facets`))).status).toBe(403);
  });
});

describe("mock notifications", () => {
  beforeEach(() => signInAs("employee"));

  it("lists my notifications with filters and an unread count", async () => {
    const page = await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications?page=1&pageSize=8`);
    expect(page.total).toBe(25);
    expect(page.items).toHaveLength(8);
    const { count } = await call<{ count: number }>("GET", `${ORG}/notifications/unread-count`);
    expect(count).toBeGreaterThanOrEqual(6);
    const unread = await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications?unread=true&pageSize=100`);
    expect(unread.total).toBe(count);
    const security = await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications?category=security&pageSize=100`);
    expect(security.items.every((n) => n.category === "security")).toBe(true);
    const critical = await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications?severity=CRITICAL&pageSize=100`);
    expect(critical.items.every((n) => n.severity === "CRITICAL")).toBe(true);
    const search = await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications?search=maintenance`);
    expect(search.total).toBeGreaterThan(0);
  });

  it("marks read / unread, reads all and deletes", async () => {
    const [first] = (await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications?unread=true&pageSize=1`)).items;
    const read = await call<NotificationItem>("POST", `${ORG}/notifications/${first!.id}/read`);
    expect(read.readAt).not.toBeNull();
    const unread = await call<NotificationItem>("POST", `${ORG}/notifications/${first!.id}/unread`);
    expect(unread.readAt).toBeNull();
    const before = (await call<{ count: number }>("GET", `${ORG}/notifications/unread-count`)).count;
    const all = await call<{ count: number }>("POST", `${ORG}/notifications/read-all`, {});
    expect(all.count).toBe(before);
    expect((await call<{ count: number }>("GET", `${ORG}/notifications/unread-count`)).count).toBe(0);
    expect(await call("DELETE", `${ORG}/notifications/${first!.id}`)).toEqual({ success: true });
    expect((await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications`)).total).toBe(24);
    expect((await failure(call("POST", `${ORG}/notifications/${first!.id}/read`))).code).toBe("NOTIFICATION_NOT_FOUND");
  });

  it("keeps notifications private to their recipient", async () => {
    const [mine] = (await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications?pageSize=1`)).items;
    signInAs("admin");
    expect((await failure(call("POST", `${ORG}/notifications/${mine!.id}/read`))).status).toBe(404);
  });

  it("reads and saves channel preferences", async () => {
    const prefs = await call<NotificationPreferences>("GET", `${ORG}/notifications/preferences`);
    expect(prefs.channels.map((c) => c.key)).toEqual(["inApp", "email", "sms", "push", "whatsapp"]);
    expect(prefs.categories.map((c) => c.key)).toEqual(["security", "team", "developer", "integrations", "billing", "system"]);
    const saved = await call<NotificationPreferences>("PUT", `${ORG}/notifications/preferences`, { categories: [{ key: "billing", channels: { whatsapp: true, email: false } }] });
    const billing = saved.categories.find((c) => c.key === "billing")!;
    expect(billing.channels).toMatchObject({ inApp: true, email: false, whatsapp: true });
    expect((await failure(call("PUT", `${ORG}/notifications/preferences`, { categories: [{ key: "nope", channels: {} }] }))).status).toBe(400);
    expect((await failure(call("PUT", `${ORG}/notifications/preferences`, { categories: [{ key: "team", channels: { fax: true } }] }))).status).toBe(400);
  });

  it("only lets notification:manage send announcements, which reach the recipients", async () => {
    expect((await failure(call("POST", `${ORG}/notifications/announcements`, { title: "Hello" }))).status).toBe(403);
    signInAs("admin");
    const res = await call<{ recipients: number }>("POST", `${ORG}/notifications/announcements`, { title: "Office closed Monday", body: "Public holiday.", severity: "WARNING", roles: ["MEMBER"] });
    expect(res.recipients).toBeGreaterThan(5);
    expect((await failure(call("POST", `${ORG}/notifications/announcements`, { title: "x" }))).status).toBe(400);
    expect((await failure(call("POST", `${ORG}/notifications/announcements`, { title: "Hi there", link: "https://evil.example" }))).status).toBe(400);
    const audit = await call<Paginated<AuditEntry>>("GET", `${ORG}/audit?entityType=Announcement&pageSize=1`);
    expect(audit.items[0]?.action).toBe("CREATE");

    // Switch user without resetting the database.
    expect(signIn("employee@waivenexa.ai", DEMO_PASSWORD!, true).ok).toBe(true);
    const [latest] = (await call<Paginated<NotificationItem>>("GET", `${ORG}/notifications?pageSize=1`)).items;
    expect(latest).toMatchObject({ title: "Office closed Monday", category: "system", severity: "WARNING", readAt: null });
  });
});

describe("mock dashboard overview", () => {
  it("returns every section for admins, computed from live tables", async () => {
    signInAs("superadmin");
    const o = await call<DashboardOverview>("GET", `${ORG}/dashboard/overview`);
    expect(o.organization.id).toBe("org_waivenexa");
    const db = getDb();
    const members = db.memberships.filter((m) => m.organizationId === "org_waivenexa");
    const n = (s: string) => members.filter((m) => m.status === s).length;
    expect(o.people).toMatchObject({ active: n("ACTIVE"), invited: n("INVITED"), deactivated: n("DEACTIVATED") });
    expect(o.departments?.total).toBe(db.departments.length);
    expect(o.teams?.total).toBe(db.teams.length);
    expect(o.roles?.custom).toBe(db.customRoles.length);
    expect(o.apiUsage?.last14Days).toHaveLength(14);
    expect(o.recentActivity).toHaveLength(10);
    expect(o.security?.mfaAdoption.total).toBe(n("ACTIVE"));
    expect(o.security?.checks.reduce((t, c) => t + c.weight, 0)).toBe(100);
    for (const k of ["workspaces", "subscription", "storage", "webhooks", "integrations", "usage", "system"] as const) expect(o[k], k).toBeDefined();
    expect(o.usage?.limits.aiCredits).not.toBeUndefined();
  });

  it("reflects changes and hides sections the caller can't read", async () => {
    signInAs("admin");
    const before = await call<DashboardOverview>("GET", `${ORG}/dashboard/overview`);
    await call("POST", `${ORG}/notifications/announcements`, { title: "Dashboard check" });
    const after = await call<DashboardOverview>("GET", `${ORG}/dashboard/overview`);
    expect(after.recentActivity?.[0]?.action).toBe("notification.announcement");
    expect(before.recentActivity?.[0]?.id).not.toBe(after.recentActivity?.[0]?.id);

    signInAs("employee");
    const o = await call<DashboardOverview>("GET", `${ORG}/dashboard/overview`);
    expect(o.people).toBeDefined();
    expect(o.integrations).toBeDefined();
    for (const k of ["subscription", "usage", "security", "recentActivity", "apiUsage", "webhooks"] as const) expect(o[k], k).toBeUndefined();
  });
});

describe("mock global search", () => {
  beforeEach(() => signInAs("admin"));

  it("finds people, teams, departments and roles", async () => {
    const people = await call<{ results: SearchResult[] }>("GET", `${ORG}/search?q=priya`);
    expect(people.results.some((r) => r.type === "user" && r.id === "usr_priya" && r.href === "/dashboard/users?id=usr_priya")).toBe(true);
    const sales = await call<{ results: SearchResult[] }>("GET", `${ORG}/search?q=sales`);
    expect(sales.results.some((r) => r.type === "department" && r.title === "Sales")).toBe(true);
    expect(sales.results.some((r) => r.type === "team" && r.title === "Enterprise Sales")).toBe(true);
    const role = await call<{ results: SearchResult[] }>("GET", `${ORG}/search?q=finance&types=role`);
    expect(role.results.every((r) => r.type === "role")).toBe(true);
    expect(role.results[0]?.title).toBe("Finance");
    const limited = await call<{ results: SearchResult[] }>("GET", `${ORG}/search?q=an&types=user&limit=2`);
    expect(limited.results).toHaveLength(2);
  });

  it("validates the query and respects permissions", async () => {
    expect((await failure(call("GET", `${ORG}/search?q=a`))).status).toBe(400);
    expect((await failure(call("GET", `${ORG}/search?q=ab&types=planet`))).status).toBe(400);
    signInAs("employee");
    const res = await call<{ results: SearchResult[] }>("GET", `${ORG}/search?q=key&types=apikey`);
    expect(res.results).toEqual([]);
  });
});
