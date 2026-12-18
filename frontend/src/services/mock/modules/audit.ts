/**
 * Mock Audit logs (`/organizations/:orgId/audit`): list with filters, facets, detail (old / new
 * values) and CSV export, mirroring backend/src/modules/foundation/audit.
 *
 * Other modules write entries with `logAudit()` (core/logs.ts); this module owns the read side and
 * ~150 historical entries across every module, built from the live core tables (people,
 * departments, teams, roles) plus the templates in data/audit.json.
 */
import type { AuditAction, AuditDetail, AuditEntry } from "@/features/foundation/audit/models/types";
import type { LogActor } from "@/features/foundation/activity/models/types";
import activityData from "../data/activity.json";
import data from "../data/audit.json";
import { badRequest, file, inDateRange, matchesSearch, notFound, paginate, prng, qs, toCsv } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import type { AccountRow, AuditRow, MockDb } from "../core/tables";
import { userSummary } from "../core/views";
import { checkRange, csvDate } from "./activity";

const ACTIONS: AuditAction[] = ["CREATE", "UPDATE", "DELETE"];

const actorUserId = (row: AuditRow) => row.actor.user?.id ?? null;

export function auditEntry(db: MockDb, row: AuditRow): AuditEntry {
  const id = actorUserId(row);
  const live = row.actor.type === "user" && id ? userSummary(db, id) : null;
  return {
    id: row.id,
    module: row.module,
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    changedFields: row.changedFields,
    actor: { ...row.actor, user: live ?? row.actor.user },
    ip: row.ip,
    browser: row.browser,
    requestId: row.requestId,
    createdAt: row.createdAt,
  };
}

function filtered(ctx: OrgContext): AuditRow[] {
  const q = ctx.query;
  const moduleName = qs.str(q, "module");
  const entityType = qs.str(q, "entityType");
  const entityId = qs.str(q, "entityId");
  const action = qs.str(q, "action");
  const actor = qs.str(q, "actorUserId");
  const search = qs.str(q, "search");
  if (action && !ACTIONS.includes(action as AuditAction)) throw badRequest("action must be one of CREATE, UPDATE, DELETE");
  const { from, to } = checkRange(q);
  return ctx.db.audit.filter(
    (r) =>
      r.organizationId === ctx.organizationId &&
      (!moduleName || r.module === moduleName) &&
      (!entityType || r.entityType === entityType) &&
      (!entityId || r.entityId === entityId) &&
      (!action || r.action === action) &&
      (!actor || actorUserId(r) === actor) &&
      inDateRange(r.createdAt, from, to) &&
      (!search ||
        matchesSearch(search, r.entityType, r.module, r.actor.label, r.actor.user?.name) ||
        r.entityId.includes(search) ||
        (r.requestId ?? "").includes(search) ||
        r.changedFields.includes(search)),
  );
}

const SORTERS = {
  createdAt: (r: AuditRow) => r.createdAt,
  module: (r: AuditRow) => r.module,
  entityType: (r: AuditRow) => r.entityType,
  action: (r: AuditRow) => r.action,
};

const json = (v: unknown) => (v === null || v === undefined ? "" : JSON.stringify(v));

function routes(r: Router) {
  r.org.get(
    "/audit",
    (ctx) => {
      const page = paginate(filtered(ctx), ctx.query, { sorters: SORTERS, defaultSort: "createdAt", defaultOrder: "desc" });
      return { ...page, items: page.items.map((row) => auditEntry(ctx.db, row)) };
    },
    { permission: "audit:read" },
  );

  r.org.get(
    "/audit/facets",
    (ctx) => {
      const rows = ctx.db.audit.filter((a) => a.organizationId === ctx.organizationId);
      return {
        modules: [...new Set(rows.map((a) => a.module))].sort(),
        entityTypes: [...new Set(rows.map((a) => a.entityType))].sort(),
        actions: ACTIONS,
      };
    },
    { permission: "audit:read" },
  );

  r.org.get(
    "/audit/export",
    (ctx) => {
      const rows = paginate(filtered(ctx), { ...ctx.query, page: "1", pageSize: "10000" }, { sorters: SORTERS, defaultSort: "createdAt", defaultOrder: "desc", maxPageSize: 10_000 }).items;
      const csv = toCsv(
        ["Time (UTC)", "Module", "Action", "Entity type", "Entity id", "Changed fields", "Old value", "New value", "Actor", "Actor email", "IP", "Browser", "Request id"],
        rows.map((row) => {
          const e = auditEntry(ctx.db, row);
          return [e.createdAt, e.module, e.action, e.entityType, e.entityId, e.changedFields.join(","), json(row.oldValue), json(row.newValue), e.actor.user?.name ?? e.actor.label ?? e.actor.type, e.actor.user?.email ?? "", e.ip, e.browser, e.requestId];
        }),
      );
      logActivity(ctx, {
        category: "SECURITY",
        action: "audit.exported",
        description: `exported audit logs (${rows.length} ${rows.length === 1 ? "row" : "rows"})`,
        metadata: { rows: rows.length },
      });
      return file(`audit-log-${csvDate()}.csv`, csv);
    },
    { permission: "audit:export" },
  );

  r.org.get(
    "/audit/:auditId",
    (ctx): AuditDetail => {
      const row = ctx.db.audit.find((a) => a.id === ctx.params.auditId && a.organizationId === ctx.organizationId);
      if (!row) throw notFound("Audit record", "AUDIT_NOT_FOUND");
      return { ...auditEntry(ctx.db, row), userAgent: row.userAgent, oldValue: row.oldValue, newValue: row.newValue };
    },
    { permission: "audit:read" },
  );
}

/* ── seed ────────────────────────────────────────────────────────────── */

type Rand = ReturnType<typeof prng>;
type Plain = Record<string, unknown>;
interface Change {
  module: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  oldValue: Plain | null;
  newValue: Plain | null;
  /** Who usually makes this kind of change. */
  by?: "admin" | "manager" | "system" | "apikey";
}

const IGNORE = new Set(["createdAt", "updatedAt"]);
function changedFields(action: AuditAction, oldValue: Plain | null, newValue: Plain | null) {
  if (action === "CREATE") return Object.keys(newValue ?? {}).filter((k) => !IGNORE.has(k));
  if (action === "DELETE") return Object.keys(oldValue ?? {}).filter((k) => !IGNORE.has(k));
  return [...new Set([...Object.keys(oldValue ?? {}), ...Object.keys(newValue ?? {})])].filter(
    // Rotated secrets are redacted on both sides but still count as a change.
    (k) => !IGNORE.has(k) && (JSON.stringify(oldValue?.[k]) !== JSON.stringify(newValue?.[k]) || /secret|hash|token|apiKey/i.test(k)),
  );
}

interface Template {
  module: string;
  entityType: string;
  entityId: string;
  weight: number;
  actions: string[];
  record?: Plain;
  updates?: { old: Plain; new: Plain }[];
}

/** Use the real id when another module seeded a row with the same name / url. */
function realId(db: MockDb, t: Template): string {
  const tableName = { Workspace: "workspaces", ApiKey: "apiKeys", Webhook: "webhooks", File: "files" }[t.entityType];
  if (!tableName || !t.record || !Array.isArray(db[tableName])) return t.entityId;
  const field = t.entityType === "Webhook" ? "url" : "name";
  const hit = (db[tableName] as Plain[]).find((x) => x[field] === t.record![field] && typeof x.id === "string");
  return (hit?.id as string) ?? t.entityId;
}

function fromTemplate(db: MockDb, r: Rand, t: Template): Change {
  const action = r.pick(t.actions) as AuditAction;
  const entityId = realId(db, t);
  const by: Change["by"] = t.module === "Billing" && t.entityType === "Subscription" && r.chance(0.3) ? "system" : undefined;
  if (action === "UPDATE" && t.updates?.length) {
    const u = r.pick(t.updates);
    return { module: t.module, entityType: t.entityType, entityId, action, oldValue: u.old, newValue: u.new, by };
  }
  const record = { ...(t.record ?? { id: entityId }), id: entityId };
  return action === "DELETE"
    ? { module: t.module, entityType: t.entityType, entityId, action, oldValue: record, newValue: null, by }
    : { module: t.module, entityType: t.entityType, entityId, action: "CREATE", oldValue: null, newValue: record, by };
}

/** Changes to people, departments, teams and roles, built from the live core tables. */
function coreChange(db: MockDb, r: Rand, kind: "users" | "departments" | "teams" | "roles"): Change {
  const org = DEMO_ORG_ID;
  const members = db.memberships.filter((m) => m.organizationId === org);
  const depts = db.departments.filter((d) => d.organizationId === org);
  const teams = db.teams.filter((t) => t.organizationId === org);
  const roles = db.customRoles.filter((x) => x.organizationId === org);
  const person = () => r.pick(members.filter((m) => m.role !== "OWNER"));
  const nameOf = (userId: string | null) => db.accounts.find((a) => a.id === userId)?.name ?? null;

  if (kind === "users") {
    const m = person();
    const variant = r.int(0, 6);
    if (variant === 0) {
      const email = `${r.pick(["rhea", "kabir", "nora", "omar", "lena"])}.${r.pick(["sharma", "iyer", "lee", "silva"])}@waivenexa.ai`;
      return { module: "Users", entityType: "Invitation", entityId: `inv_${r.int(10000, 99999)}`, action: "CREATE", oldValue: null, newValue: { email, role: r.pick(["MEMBER", "MEMBER", "MANAGER", "VIEWER"]), departmentId: r.pick(depts).id, expiresAt: new Date(Date.now() + 7 * 86_400_000).toISOString() }, by: "manager" };
    }
    if (variant === 1) {
      const from = m.role === "ADMIN" ? "MANAGER" : m.role === "MANAGER" || m.role === "VIEWER" ? "MEMBER" : "VIEWER";
      return { module: "Users", entityType: "Membership", entityId: m.id, action: "UPDATE", oldValue: { role: from }, newValue: { role: m.role }, by: "admin" };
    }
    if (variant === 2) return { module: "Users", entityType: "Membership", entityId: m.id, action: "UPDATE", oldValue: { jobTitle: r.pick(data.jobTitles) }, newValue: { jobTitle: m.jobTitle }, by: "manager" };
    if (variant === 3) {
      const other = r.pick(depts.filter((d) => d.id !== m.departmentId));
      return { module: "Users", entityType: "Membership", entityId: m.id, action: "UPDATE", oldValue: { departmentId: other?.id ?? null }, newValue: { departmentId: m.departmentId }, by: "manager" };
    }
    if (variant === 4) return { module: "Users", entityType: "Membership", entityId: m.id, action: "UPDATE", oldValue: { status: "ACTIVE", deactivatedAt: null }, newValue: { status: "DEACTIVATED", deactivatedAt: new Date(Date.now() - r.int(1, 40) * 86_400_000).toISOString() }, by: "admin" };
    if (variant === 5) {
      const a = db.accounts.find((x) => x.id === m.userId)!;
      return { module: "Users", entityType: "User", entityId: a.id, action: "UPDATE", oldValue: { phone: null }, newValue: { phone: a.phone ?? "+91 98450 12345" }, by: "manager" };
    }
    return { module: "Users", entityType: "Membership", entityId: `mem_former_${r.int(100, 999)}`, action: "DELETE", oldValue: { userId: `usr_former_${r.int(100, 999)}`, email: `${r.pick(["intern", "contractor", "temp"])}${r.int(1, 9)}@waivenexa.ai`, role: "MEMBER", status: "DEACTIVATED", jobTitle: "Contractor" }, newValue: null, by: "admin" };
  }

  if (kind === "departments") {
    const d = r.pick(depts);
    const variant = r.int(0, 4);
    if (variant === 0) return { module: "Departments", entityType: "Department", entityId: d.id, action: "UPDATE", oldValue: { description: r.pick(data.departmentDescriptions) }, newValue: { description: d.description }, by: "manager" };
    if (variant === 1) {
      const prev = r.pick(members.filter((m) => m.userId !== d.headUserId)).userId;
      return { module: "Departments", entityType: "Department", entityId: d.id, action: "UPDATE", oldValue: { headUserId: prev, headName: nameOf(prev) }, newValue: { headUserId: d.headUserId, headName: nameOf(d.headUserId) }, by: "admin" };
    }
    if (variant === 2) {
      const row = { id: "dep_legal", name: "Legal & Compliance", description: "Contracts, privacy and regulatory compliance.", headUserId: null };
      const del = r.chance(0.5);
      return { module: "Departments", entityType: "Department", entityId: row.id, action: del ? "DELETE" : "CREATE", oldValue: del ? row : null, newValue: del ? null : row, by: "admin" };
    }
    if (variant === 3) return { module: "Departments", entityType: "Department", entityId: d.id, action: "UPDATE", oldValue: { name: d.name === "Customer Success" ? "Support" : `${d.name} Team` }, newValue: { name: d.name }, by: "admin" };
    return { module: "Departments", entityType: "Department", entityId: d.id, action: "CREATE", oldValue: null, newValue: { id: d.id, name: d.name, description: d.description, headUserId: d.headUserId }, by: "admin" };
  }

  if (kind === "teams") {
    const t = r.pick(teams);
    const variant = r.int(0, 4);
    const tm = db.teamMembers.filter((x) => x.teamId === t.id);
    if (variant === 0 && tm.length) {
      const m = r.pick(tm);
      const add = r.chance(0.7);
      const row = { id: `${t.id}:${m.userId}`, teamId: t.id, team: t.name, userId: m.userId, name: nameOf(m.userId) };
      return { module: "Teams", entityType: "TeamMember", entityId: row.id, action: add ? "CREATE" : "DELETE", oldValue: add ? null : row, newValue: add ? row : null, by: "manager" };
    }
    if (variant === 1) {
      const prev = r.pick(members).userId;
      return { module: "Teams", entityType: "Team", entityId: t.id, action: "UPDATE", oldValue: { managerUserId: prev, managerName: nameOf(prev) }, newValue: { managerUserId: t.managerUserId, managerName: nameOf(t.managerUserId) }, by: "manager" };
    }
    if (variant === 2) return { module: "Teams", entityType: "Team", entityId: t.id, action: "UPDATE", oldValue: { description: r.pick(data.teamDescriptions) }, newValue: { description: t.description }, by: "manager" };
    if (variant === 3) {
      const row = { id: "team_partnerships", name: "Partnerships", description: "Channel and technology partners.", departmentId: "dep_sales", managerUserId: "usr_rohan" };
      const del = r.chance(0.5);
      return { module: "Teams", entityType: "Team", entityId: row.id, action: del ? "DELETE" : "CREATE", oldValue: del ? row : null, newValue: del ? null : row, by: "manager" };
    }
    return { module: "Teams", entityType: "Team", entityId: t.id, action: "CREATE", oldValue: null, newValue: { id: t.id, name: t.name, description: t.description, departmentId: t.departmentId, managerUserId: t.managerUserId }, by: "manager" };
  }

  const ro = roles.length ? r.pick(roles) : null;
  const variant = r.int(0, 3);
  if (ro && variant <= 1) {
    const removed = r.pick(ro.permissions);
    return { module: "Roles", entityType: "Role", entityId: ro.id, action: "UPDATE", oldValue: { permissions: ro.permissions.filter((p) => p !== removed) }, newValue: { permissions: ro.permissions }, by: "admin" };
  }
  if (ro && variant === 2) {
    const m = person();
    return { module: "Roles", entityType: "MembershipRole", entityId: m.id, action: "UPDATE", oldValue: { customRoles: [] }, newValue: { customRoles: [ro.name] }, by: "admin" };
  }
  const row = { id: "role_contractor", key: "contractor", name: "Contractor", description: "Time-boxed access for external contractors.", color: "#f59e0b", permissions: ["storage:read", "team:read"] };
  const del = r.chance(0.4);
  return { module: "Roles", entityType: "Role", entityId: row.id, action: del ? "DELETE" : "CREATE", oldValue: del ? row : null, newValue: del ? null : row, by: "admin" };
}

function seedAudit(db: MockDb) {
  const r = prng(4_157);
  const org = DEMO_ORG_ID;
  const accountOf = (id: string) => db.accounts.find((a) => a.id === id);
  const active = db.memberships.filter((m) => m.organizationId === org && m.status === "ACTIVE");
  const admins = active.filter((m) => m.role === "OWNER" || m.role === "ADMIN").flatMap((m) => accountOf(m.userId) ?? []);
  const managers = active.filter((m) => m.role === "MANAGER").flatMap((m) => accountOf(m.userId) ?? []);
  if (!admins.length) return;

  const templates = data.templates as Template[];
  const sources: { weight: number; make: () => Change }[] = [
    { weight: 30, make: () => coreChange(db, r, "users") },
    { weight: 12, make: () => coreChange(db, r, "departments") },
    { weight: 15, make: () => coreChange(db, r, "teams") },
    { weight: 12, make: () => coreChange(db, r, "roles") },
    ...templates.map((t) => ({ weight: t.weight, make: () => fromTemplate(db, r, t) })),
  ];
  const total = sources.reduce((t, s) => t + s.weight, 0);
  const pick = () => {
    let n = r.next() * total;
    for (const s of sources) if ((n -= s.weight) < 0) return s.make();
    return sources[0]!.make();
  };

  const home = new Map(db.accounts.map((a, i) => [a.id, { ip: activityData.ips[i % activityData.ips.length]!, client: activityData.clients[i % 5]! }]));
  const apiKey = activityData.apiKeys[0]!;
  const hex = () => Array.from({ length: 16 }, () => "0123456789abcdef"[r.int(0, 15)]).join("");
  const DAY = 86_400_000;
  const now = Date.now();
  const rows: AuditRow[] = [];

  for (let i = 0, attempts = 0; i < 150 && attempts < 1000; attempts++) {
    const c = pick();
    const fields = changedFields(c.action, c.oldValue, c.newValue);
    if (!fields.length) continue; // an UPDATE that changed nothing is never recorded
    i++;
    const by = c.by ?? "admin";
    const useApiKey = by !== "system" && (c.module === "Users" || c.module === "Storage") && r.chance(0.08);
    let account: AccountRow | null = null;
    if (!useApiKey && by !== "system") account = by === "manager" && managers.length && r.chance(0.6) ? r.pick(managers) : r.pick(admins);
    const actor: LogActor = useApiKey
      ? { type: "api_key", user: null, apiKeyId: apiKey.id, label: "API key" }
      : account
        ? { type: "user", user: { id: account.id, name: account.name, email: account.email, avatarUrl: account.avatarUrl }, apiKeyId: null, label: account.email }
        : { type: "system", user: null, apiKeyId: null, label: "System" };
    const place = account ? home.get(account.id)! : null;
    const client = useApiKey ? activityData.apiClient : place?.client ?? null;
    rows.push({
      id: `aud_seed_${String(i).padStart(4, "0")}`,
      organizationId: org,
      module: c.module,
      action: c.action,
      entityType: c.entityType,
      entityId: c.entityId,
      changedFields: fields,
      actor,
      ip: useApiKey ? "34.93.12.208" : (place?.ip ?? null),
      browser: client?.browser ?? null,
      userAgent: client?.userAgent ?? null,
      requestId: `req_${hex()}`,
      oldValue: c.oldValue,
      newValue: c.newValue,
      createdAt: new Date(now - Math.pow(r.next(), 1.2) * 60 * DAY - r.int(10, 59) * 60_000).toISOString(),
    });
  }

  db.audit.push(...rows);
  db.audit.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

const mockModule: MockModule = {
  name: "audit",
  seed: seedAudit,
  routes,
};

export { mockModule as module };
