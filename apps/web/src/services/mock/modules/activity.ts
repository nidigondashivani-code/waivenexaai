/**
 * Mock Activity logs (`/organizations/:orgId/activity`): list with filters, facets, detail and CSV
 * export, mirroring services/authentication-service/src/foundation/activity.
 *
 * An organization's timeline is its own entries plus the account-level entries (sign-ins, sign-outs,
 * password / 2FA changes) of its members, exactly like the real ActivityQueryService. The seed adds
 * ~300 entries over the last 60 days across every category, by the seeded people and API keys.
 */
import type { ActivityCategory, ActivityDetail, ActivityEntry, LogActor } from "@/modules/foundation/activity/types";
import data from "../data/activity.json";
import { badRequest, file, inDateRange, matchesSearch, notFound, paginate, prng, qs, toCsv, type Query } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity } from "../core/logs";
import { DEMO_ORG_ID, SEED_USERS } from "../core/seed";
import type { AccountRow, ActivityRow, MockDb } from "../core/tables";
import { userSummary } from "../core/views";

/* ── shared helpers (also used by the dashboard) ─────────────────────── */

export interface CatalogEntry {
  type: string;
  group: string;
  category: ActivityCategory;
  description: string;
  template: string;
}

export const ACTIVITY_CATALOG = data.catalog as CatalogEntry[];
const CATALOG = new Map(ACTIVITY_CATALOG.map((c) => [c.type, c]));

/** Fill a catalog sentence ("invited {email} as {roleName}") from the entry's metadata. */
export function describe(action: string, meta: Record<string, unknown>): string {
  const t = CATALOG.get(action)?.template ?? action;
  return t.replace(/\{(\w+)\}/g, (_m, k: string) => (meta[k] === undefined || meta[k] === null ? "" : String(meta[k]))).replace(/\s+/g, " ").trim();
}

/** Rows visible in an organization's timeline (newest first, as stored). */
export function activityInScope(db: MockDb, organizationId: string): ActivityRow[] {
  const members = new Set(db.memberships.filter((m) => m.organizationId === organizationId && m.status !== "INVITED").map((m) => m.userId));
  return db.activity.filter((a) => a.organizationId === organizationId || (a.organizationId === null && !!a.userId && members.has(a.userId)));
}

const actorUserId = (row: ActivityRow) => row.userId ?? row.actor.user?.id ?? null;

/** The list shape (no metadata / tenant columns); the actor's name is read live like the API does. */
export function activityEntry(db: MockDb, row: ActivityRow): ActivityEntry {
  const id = actorUserId(row);
  const live = row.actor.type === "user" && id ? userSummary(db, id) : null;
  return {
    id: row.id,
    category: row.category,
    action: row.action,
    description: row.description,
    actor: { ...row.actor, user: live ?? row.actor.user },
    target: row.target,
    ip: row.ip,
    userAgent: row.userAgent,
    browser: row.browser,
    scope: row.organizationId ? "organization" : "account",
    createdAt: row.createdAt,
  };
}

const sortByDateDesc = (rows: { createdAt: string }[]) => rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));

/* ── filters ─────────────────────────────────────────────────────────── */

const CATEGORIES = data.categories.map((c) => c.value) as ActivityCategory[];

/** Same validation as log-filters.ts: from must not be after to. */
export function checkRange(query: Query) {
  const from = qs.str(query, "from");
  const to = qs.str(query, "to");
  if (from && to && from.slice(0, 10) > to.slice(0, 10)) throw badRequest('"from" must be before "to"', "INVALID_DATE_RANGE");
  return { from: from?.slice(0, 10), to: to?.slice(0, 10) };
}

function filtered(ctx: OrgContext): ActivityRow[] {
  const q = ctx.query;
  const category = qs.str(q, "category");
  if (category && !CATEGORIES.includes(category as ActivityCategory)) throw badRequest("category must be one of " + CATEGORIES.join(", "));
  const actor = qs.str(q, "actorUserId");
  const action = qs.str(q, "action");
  const targetId = qs.str(q, "targetId");
  const search = qs.str(q, "search");
  const { from, to } = checkRange(q);
  return activityInScope(ctx.db, ctx.organizationId).filter(
    (r) =>
      (!category || r.category === category) &&
      (!actor || actorUserId(r) === actor) &&
      (!action || (action.endsWith(".") ? r.action.startsWith(action) : r.action === action)) &&
      (!targetId || r.target?.id === targetId) &&
      inDateRange(r.createdAt, from, to) &&
      matchesSearch(search, r.description, r.actor.label, r.actor.user?.name, r.action, r.ip),
  );
}

const SORTERS = {
  createdAt: (r: ActivityRow) => r.createdAt,
  category: (r: ActivityRow) => r.category,
  action: (r: ActivityRow) => r.action,
};

export const csvDate = () => new Date().toISOString().slice(0, 10);

/* ── routes ──────────────────────────────────────────────────────────── */

function routes(r: Router) {
  r.org.get(
    "/activity",
    (ctx) => {
      const page = paginate(filtered(ctx), ctx.query, { sorters: SORTERS, defaultSort: "createdAt", defaultOrder: "desc" });
      return { ...page, items: page.items.map((row) => activityEntry(ctx.db, row)) };
    },
    { permission: "activity:read" },
  );

  r.org.get(
    "/activity/facets",
    () => ({
      categories: data.categories,
      actions: ACTIVITY_CATALOG.map((c) => ({ value: c.type, label: c.description, group: c.group, category: c.category })),
    }),
    { permission: "activity:read" },
  );

  r.org.get(
    "/activity/export",
    (ctx) => {
      const sorted = paginate(filtered(ctx), { ...ctx.query, page: "1", pageSize: "10000" }, { sorters: SORTERS, defaultSort: "createdAt", defaultOrder: "desc", maxPageSize: 10_000 }).items;
      const rows = sorted.map((row) => activityEntry(ctx.db, row));
      const csv = toCsv(
        ["Time (UTC)", "Category", "Action", "Actor", "Actor email", "Description", "Target type", "Target id", "IP", "Browser"],
        rows.map((e) => [e.createdAt, e.category, e.action, e.actor.user?.name ?? e.actor.label ?? e.actor.type, e.actor.user?.email ?? "", e.description, e.target?.type ?? "", e.target?.id ?? "", e.ip, e.browser]),
      );
      logActivity(ctx, {
        category: "SECURITY",
        action: "activity.exported",
        description: `exported the activity log (${rows.length} ${rows.length === 1 ? "row" : "rows"})`,
        metadata: { rows: rows.length },
      });
      return file(`activity-${csvDate()}.csv`, csv);
    },
    { permission: "activity:export" },
  );

  r.org.get(
    "/activity/:activityId",
    (ctx): ActivityDetail => {
      const row = activityInScope(ctx.db, ctx.organizationId).find((a) => a.id === ctx.params.activityId);
      if (!row) throw notFound("Activity entry", "ACTIVITY_NOT_FOUND");
      return { ...activityEntry(ctx.db, row), metadata: row.metadata ?? null };
    },
    { permission: "activity:read" },
  );
}

/* ── seed ────────────────────────────────────────────────────────────── */

type Rand = ReturnType<typeof prng>;
type Meta = Record<string, unknown>;
interface Built {
  meta: Meta;
  target?: { type: string; id: string } | null;
  /** Account-level entry (sign-in, password …): organizationId null. */
  account?: boolean;
}
type ActorKind = "member" | "admin" | "manager" | "apikey" | "system";
interface Scenario {
  action: string;
  weight: number;
  actor: ActorKind;
  /** Pick the actor themselves as the subject (sign-ins). */
  build: (g: Gen, actor: AccountRow | null) => Built;
}

interface Named {
  id: string;
  name: string;
}

interface Gen {
  r: Rand;
  db: MockDb;
  people: AccountRow[];
  workspaces: Named[];
  files: Named[];
  webhooks: { id: string; url: string }[];
  apiKeys: { id: string; name: string; prefix: string }[];
}

const str = (v: unknown) => (typeof v === "string" ? v : null);
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");

/** Rows of another module's table when it exists, else plausible fallbacks with stable ids. */
function namedRows(db: MockDb, tableName: string, fallback: string[], prefix: string, field = "name"): Named[] {
  const rows = (Array.isArray(db[tableName]) ? (db[tableName] as Record<string, unknown>[]) : []).filter((x) => !x.organizationId || x.organizationId === DEMO_ORG_ID);
  const real = rows.flatMap((x) => (str(x.id) && str(x[field]) ? [{ id: x.id as string, name: x[field] as string }] : []));
  return real.length ? real : fallback.map((name) => ({ id: `${prefix}_${slug(name)}`, name }));
}

const ROLE_NAMES = { OWNER: "Owner", ADMIN: "Organization Admin", MANAGER: "Manager", MEMBER: "Employee", VIEWER: "Viewer" } as const;

function scenarios(): Scenario[] {
  const person = (g: Gen, actor: AccountRow | null) => {
    const others = g.people.filter((p) => p.id !== actor?.id);
    const p = g.r.pick(others.length ? others : g.people);
    return { meta: { email: p.email }, target: { type: "user", id: p.id } };
  };
  const dept = (g: Gen) => {
    const d = g.r.pick(g.db.departments.filter((x) => x.organizationId === DEMO_ORG_ID));
    return { meta: { name: d.name }, target: { type: "department", id: d.id } };
  };
  const team = (g: Gen) => {
    const t = g.r.pick(g.db.teams.filter((x) => x.organizationId === DEMO_ORG_ID));
    return { meta: { name: t.name }, target: { type: "team", id: t.id } };
  };
  const role = (g: Gen) => {
    const roles = g.db.customRoles.filter((x) => x.organizationId === DEMO_ORG_ID);
    const ro = roles.length ? g.r.pick(roles) : { id: "role_support_lead", name: "Support Lead" };
    return { meta: { name: ro.name }, target: { type: "role", id: ro.id } };
  };
  const ws = (g: Gen) => {
    const w = g.r.pick(g.workspaces);
    return { meta: { name: w.name }, target: { type: "workspace", id: w.id } };
  };
  const key = (g: Gen) => {
    const k = g.r.pick(g.apiKeys);
    return { meta: { name: k.name, prefix: k.prefix }, target: { type: "api_key", id: k.id } };
  };
  const hook = (g: Gen) => {
    const w = g.r.pick(g.webhooks);
    return { meta: { url: w.url }, target: { type: "webhook", id: w.id } };
  };
  const integ = (g: Gen) => {
    const name = g.r.pick(data.integrations);
    return { meta: { provider: slug(name), providerName: name }, target: { type: "integration", id: slug(name) } };
  };
  const self = (_g: Gen, a: AccountRow | null): Built => ({ meta: {}, target: a ? { type: "user", id: a.id } : null, account: true });

  return [
    // Sign-ins and sign-outs (account level)
    { action: "auth.login", weight: 70, actor: "member", build: (g, a) => ({ ...self(g, a), meta: { method: g.r.pick(["password", "password", "password", "Google", "SSO", "a passkey"]) } }) },
    { action: "auth.logout", weight: 32, actor: "member", build: self },
    { action: "auth.login_failed", weight: 12, actor: "member", build: (g, a) => ({ ...self(g, a), meta: { reason: g.r.pick(data.loginFailures), suspicious: true } }) },
    { action: "auth.password_changed", weight: 4, actor: "member", build: self },
    { action: "auth.mfa_enabled", weight: 4, actor: "member", build: self },
    { action: "auth.mfa_disabled", weight: 1, actor: "member", build: self },
    // Users, departments, teams
    { action: "user.invited", weight: 7, actor: "manager", build: (g) => ({ meta: { email: `${g.r.pick(["rhea", "aditya", "sam", "nora", "kabir", "lena", "omar"])}.${g.r.pick(["sharma", "patel", "lee", "iyer", "silva"])}@waivenexa.ai`, roleName: g.r.pick(["Employee", "Employee", "Manager", "Viewer"]) }, target: { type: "invitation", id: `inv_${g.r.int(1000, 9999)}` } }) },
    { action: "user.invitation_accepted", weight: 3, actor: "member", build: (_g, a) => ({ meta: { email: a?.email ?? "" }, target: a ? { type: "user", id: a.id } : null }) },
    { action: "user.invitation_revoked", weight: 1, actor: "admin", build: (g) => ({ meta: { email: `contractor${g.r.int(1, 9)}@freelance.dev` }, target: { type: "invitation", id: `inv_${g.r.int(1000, 9999)}` } }) },
    { action: "user.created", weight: 2, actor: "admin", build: person },
    { action: "user.updated", weight: 8, actor: "manager", build: (g, a) => { const p = person(g, a); return { ...p, meta: { ...p.meta, fields: [g.r.pick(["jobTitle", "phone", "departmentId", "name"])] } }; } },
    { action: "user.role_changed", weight: 3, actor: "admin", build: (g, a) => { const p = person(g, a); return { ...p, meta: { ...p.meta, roleName: g.r.pick(Object.values(ROLE_NAMES).slice(1)) } }; } },
    { action: "user.deactivated", weight: 1, actor: "admin", build: person },
    { action: "user.reactivated", weight: 1, actor: "admin", build: person },
    { action: "user.password_reset_sent", weight: 2, actor: "admin", build: person },
    { action: "department.created", weight: 1, actor: "admin", build: dept },
    { action: "department.updated", weight: 3, actor: "manager", build: dept },
    { action: "department.members_changed", weight: 3, actor: "manager", build: dept },
    { action: "team.created", weight: 2, actor: "manager", build: team },
    { action: "team.updated", weight: 3, actor: "manager", build: team },
    { action: "team.members_changed", weight: 5, actor: "manager", build: team },
    { action: "file.uploaded", weight: 9, actor: "member", build: (g) => { const f = g.r.pick(g.files); return { meta: { name: f.name }, target: { type: "file", id: f.id } }; } },
    { action: "file.deleted", weight: 2, actor: "manager", build: (g) => { const f = g.r.pick(g.files); return { meta: { name: f.name }, target: { type: "file", id: f.id } }; } },
    // Roles & permissions
    { action: "role.updated", weight: 2, actor: "admin", build: role },
    { action: "role.assigned", weight: 3, actor: "admin", build: (g, a) => { const ro = role(g); const p = person(g, a); return { meta: { ...ro.meta, ...p.meta }, target: p.target }; } },
    { action: "role.unassigned", weight: 1, actor: "admin", build: (g, a) => { const ro = role(g); const p = person(g, a); return { meta: { ...ro.meta, ...p.meta }, target: p.target }; } },
    { action: "permission.created", weight: 1, actor: "admin", build: (g) => { const k = g.r.pick(data.customPermissions); return { meta: { key: k }, target: { type: "permission", id: k } }; } },
    { action: "user.permission_overridden", weight: 2, actor: "admin", build: (g, a) => { const p = person(g, a); const deny = g.r.chance(0.3); return { ...p, meta: { ...p.meta, permission: g.r.pick(data.permissions), effect: deny ? "DENY" : "ALLOW", verb: deny ? "denied" : "allowed" } }; } },
    // Organization, workspaces, billing, settings
    { action: "organization.updated", weight: 3, actor: "admin", build: (g) => ({ meta: { section: g.r.pick(data.orgSections) }, target: { type: "organization", id: DEMO_ORG_ID } }) },
    { action: "organization.location_created", weight: 1, actor: "admin", build: (g) => { const n = g.r.pick(data.locations); return { meta: { name: n }, target: { type: "location", id: `loc_${slug(n)}` } }; } },
    { action: "workspace.created", weight: 2, actor: "admin", build: ws },
    { action: "workspace.updated", weight: 3, actor: "admin", build: ws },
    { action: "workspace.archived", weight: 1, actor: "admin", build: ws },
    { action: "workspace.member_added", weight: 5, actor: "manager", build: (g, a) => { const w = ws(g); return { meta: { workspace: w.meta.name, email: (person(g, a).meta as Meta).email }, target: w.target }; } },
    { action: "workspace.member_removed", weight: 1, actor: "manager", build: (g, a) => { const w = ws(g); return { meta: { workspace: w.meta.name, email: (person(g, a).meta as Meta).email }, target: w.target }; } },
    { action: "settings.updated", weight: 3, actor: "admin", build: (g) => ({ meta: { section: g.r.pick(data.settingsSections) }, target: { type: "organization", id: DEMO_ORG_ID } }) },
    { action: "billing.invoice_created", weight: 2, actor: "system", build: (g) => { const n = g.r.pick(data.invoiceNumbers); return { meta: { number: n }, target: { type: "invoice", id: `inv_${slug(n)}` } }; } },
    { action: "billing.invoice_paid", weight: 2, actor: "system", build: (g) => { const n = g.r.pick(data.invoiceNumbers); return { meta: { number: n, amount: "₹6,999.00" }, target: { type: "invoice", id: `inv_${slug(n)}` } }; } },
    { action: "billing.payment_method_added", weight: 1, actor: "admin", build: (g) => ({ meta: { label: g.r.pick(data.paymentMethods) }, target: null }) },
    { action: "billing.coupon_applied", weight: 1, actor: "admin", build: (g) => ({ meta: { code: g.r.pick(data.coupons) }, target: null }) },
    { action: "billing.account_updated", weight: 1, actor: "admin", build: () => ({ meta: { fields: ["taxId", "billingEmail"] }, target: null }) },
    { action: "notification.announcement", weight: 1, actor: "admin", build: (g) => ({ meta: { ...g.r.pick(data.announcements) }, target: null }) },
    // Developer platform and API traffic
    { action: "api.request", weight: 26, actor: "apikey", build: (g) => { const req = g.r.pick(data.apiRequests); const status = g.r.pick(req.statuses); return { meta: { method: req.method, path: req.path, status, durationMs: g.r.int(18, 640) }, target: null }; } },
    { action: "user.invited", weight: 2, actor: "apikey", build: (g) => ({ meta: { email: `${g.r.pick(["arya", "jon", "mira", "tara"])}.${g.r.pick(["k", "m", "s"])}@partner.io`, roleName: "Employee", via: "API" }, target: { type: "invitation", id: `inv_${g.r.int(1000, 9999)}` } }) },
    { action: "file.uploaded", weight: 3, actor: "apikey", build: (g) => { const f = g.r.pick(g.files); return { meta: { name: f.name, via: "API" }, target: { type: "file", id: f.id } }; } },
    { action: "apikey.created", weight: 2, actor: "admin", build: key },
    { action: "apikey.updated", weight: 1, actor: "admin", build: key },
    { action: "apikey.regenerated", weight: 1, actor: "admin", build: key },
    { action: "apikey.revoked", weight: 1, actor: "admin", build: key },
    { action: "webhook.created", weight: 1, actor: "admin", build: hook },
    { action: "webhook.updated", weight: 2, actor: "admin", build: hook },
    { action: "webhook.test", weight: 2, actor: "admin", build: hook },
    { action: "webhook.secret_rotated", weight: 1, actor: "admin", build: hook },
    { action: "oauth_app.created", weight: 1, actor: "admin", build: (g) => { const n = g.r.pick(data.oauthApps); return { meta: { name: n }, target: { type: "oauth_app", id: `app_${slug(n)}` } }; } },
    { action: "personal_token.created", weight: 1, actor: "member", build: (g) => { const n = g.r.pick(data.personalTokens); return { meta: { name: n }, target: { type: "personal_token", id: `pat_${slug(n)}` } }; } },
    { action: "integration.connected", weight: 2, actor: "admin", build: integ },
    { action: "integration.updated", weight: 1, actor: "admin", build: integ },
    { action: "integration.disconnected", weight: 1, actor: "admin", build: integ },
    // System and security
    { action: "integration.error", weight: 2, actor: "system", build: (g) => { const i = integ(g); return { ...i, meta: { ...i.meta, error: g.r.pick(data.integrationErrors) } }; } },
    { action: "webhook.disabled", weight: 1, actor: "system", build: (g) => { const h = hook(g); return { ...h, meta: { ...h.meta, failures: 15 } }; } },
    { action: "billing.usage_threshold", weight: 2, actor: "system", build: (g) => ({ meta: { ...g.r.pick(data.usageMetrics) }, target: null }) },
    { action: "security.settings_updated", weight: 3, actor: "admin", build: (g) => ({ meta: { section: g.r.pick(data.securitySections) }, target: { type: "organization", id: DEMO_ORG_ID } }) },
    { action: "security.ip_blocked", weight: 1, actor: "admin", build: (g) => { const c = g.r.pick(data.blockedCidrs); return { meta: { cidr: c }, target: { type: "blocked_ip", id: `bip_${slug(c)}` } }; } },
    { action: "security.session_revoked", weight: 2, actor: "admin", build: person },
    { action: "activity.exported", weight: 1, actor: "admin", build: (g) => ({ meta: { rows: g.r.int(120, 2400) }, target: null }) },
    { action: "audit.exported", weight: 1, actor: "admin", build: (g) => ({ meta: { rows: g.r.int(40, 900) }, target: null }) },
  ];
}

const userActor = (a: AccountRow): LogActor => ({ type: "user", user: { id: a.id, name: a.name, email: a.email, avatarUrl: a.avatarUrl }, apiKeyId: null, label: a.email });

function seedActivity(db: MockDb) {
  const r = prng(20_251_214);
  const org = DEMO_ORG_ID;
  const members = db.memberships.filter((m) => m.organizationId === org && m.status !== "INVITED");
  const accountOf = (id: string) => db.accounts.find((a) => a.id === id);
  const active = members.filter((m) => m.status === "ACTIVE").flatMap((m) => accountOf(m.userId) ?? []);
  const admins = members.filter((m) => m.status === "ACTIVE" && (m.role === "OWNER" || m.role === "ADMIN")).flatMap((m) => accountOf(m.userId) ?? []);
  const managers = members.filter((m) => m.status === "ACTIVE" && (m.role === "OWNER" || m.role === "ADMIN" || m.role === "MANAGER")).flatMap((m) => accountOf(m.userId) ?? []);
  const deactivated = members.filter((m) => m.status === "DEACTIVATED").flatMap((m) => accountOf(m.userId) ?? []);
  if (!active.length) return;

  const keyRows = (Array.isArray(db.apiKeys) ? (db.apiKeys as Record<string, unknown>[]) : []).filter((k) => k.organizationId === org && str(k.id) && str(k.name) && (k.kind === undefined || k.kind === "ORGANIZATION") && !k.revokedAt);
  const g: Gen = {
    r,
    db,
    people: active,
    workspaces: namedRows(db, "workspaces", data.workspaces, "ws"),
    files: namedRows(db, "files", data.files, "file"),
    webhooks: (() => {
      const rows = (Array.isArray(db.webhooks) ? (db.webhooks as Record<string, unknown>[]) : []).filter((w) => w.organizationId === org && str(w.id) && str(w.url));
      return rows.length ? rows.map((w) => ({ id: w.id as string, url: w.url as string })) : data.webhooks.map((url, i) => ({ id: `wh_seed_${i + 1}`, url }));
    })(),
    apiKeys: keyRows.length ? keyRows.map((k) => ({ id: k.id as string, name: k.name as string, prefix: str(k.prefix) ?? "wn_live" })) : data.apiKeys,
  };

  // Each person mostly signs in from the same place and device.
  const home = new Map(db.accounts.map((a, i) => [a.id, { ip: data.ips[i % data.ips.length]!, client: data.clients[i % 5]! }]));
  const all = scenarios();
  const totalWeight = all.reduce((t, s) => t + s.weight, 0);
  const pickScenario = () => {
    let n = r.next() * totalWeight;
    for (const s of all) if ((n -= s.weight) < 0) return s;
    return all[0]!;
  };

  const DAY = 86_400_000;
  const now = Date.now();
  const rows: ActivityRow[] = [];
  const COUNT = 300;
  for (let i = 0; i < COUNT; i++) {
    const s = pickScenario();
    const ageMs = Math.pow(r.next(), 1.25) * 60 * DAY + r.int(5, 50) * 60_000;
    // Former members only appear in entries from before they were deactivated.
    const pool = s.actor === "admin" ? admins : s.actor === "manager" ? managers : active;
    const actorAccount =
      s.actor === "apikey" || s.actor === "system" ? null : s.actor === "member" && deactivated.length && ageMs > 46 * DAY && r.chance(0.15) ? r.pick(deactivated) : r.pick(pool.length ? pool : active);
    const built = s.build(g, actorAccount);
    const def = CATALOG.get(s.action)!;
    const key = s.actor === "apikey" ? r.pick(g.apiKeys) : null;
    const place = actorAccount ? home.get(actorAccount.id)! : null;
    const mobile = !!actorAccount && r.chance(0.18);
    const client = key ? data.apiClient : s.actor === "system" ? null : mobile ? r.pick(data.clients.slice(5)) : place!.client;
    const ip = key ? r.pick(["34.93.12.208", "35.200.140.77", "13.233.91.4"]) : s.actor === "system" ? null : s.action === "auth.login_failed" && r.chance(0.5) ? r.pick(data.suspiciousIps) : mobile ? r.pick(data.ips) : place!.ip;
    const actor: LogActor = key
      ? { type: "api_key", user: null, apiKeyId: key.id, label: `${key.name} (${key.prefix}…)` }
      : actorAccount
        ? userActor(actorAccount)
        : { type: "system", user: null, apiKeyId: null, label: "System" };
    rows.push({
      id: `act_seed_${String(i + 1).padStart(4, "0")}`,
      organizationId: built.account ? null : org,
      userId: actorAccount?.id ?? null,
      category: def.category,
      action: s.action,
      description: describe(s.action, built.meta),
      actor,
      target: built.target ?? null,
      ip,
      userAgent: client?.userAgent ?? null,
      browser: client?.browser ?? null,
      scope: built.account ? "account" : "organization",
      metadata: Object.keys(built.meta).length ? built.meta : null,
      createdAt: new Date(now - ageMs).toISOString(),
    });
  }

  // A few guaranteed recent entries for the demo accounts so every screen has something fresh.
  const recent: [string, string, number][] = [
    [SEED_USERS.admin, "security.settings_updated", 42],
    [SEED_USERS.manager, "team.members_changed", 95],
    [SEED_USERS.superAdmin, "billing.invoice_paid", 180],
    [SEED_USERS.employee, "file.uploaded", 240],
  ];
  recent.forEach(([userId, action, minutes], i) => {
    const a = accountOf(userId);
    if (!a) return;
    const s = all.find((x) => x.action === action)!;
    const built = s.build(g, a);
    const def = CATALOG.get(action)!;
    const place = home.get(a.id)!;
    rows.push({
      id: `act_seed_recent_${i + 1}`,
      organizationId: org,
      userId: a.id,
      category: def.category,
      action,
      description: describe(action, built.meta),
      actor: userActor(a),
      target: built.target ?? null,
      ip: place.ip,
      userAgent: place.client.userAgent,
      browser: place.client.browser,
      scope: "organization",
      metadata: Object.keys(built.meta).length ? built.meta : null,
      createdAt: new Date(now - minutes * 60_000).toISOString(),
    });
  });

  db.activity.push(...rows);
  sortByDateDesc(db.activity);
}

const mockModule: MockModule = {
  name: "activity",
  seed: seedActivity,
  routes,
};

export { mockModule as module };
