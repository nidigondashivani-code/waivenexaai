/**
 * Mock Roles module (`/organizations/:orgId/roles…`): the five system roles (permissions from the
 * organization's editable base-role matrix, member counts) and custom roles — named permission
 * bundles assigned on top of the base role. Every grant passes the catalog check and the
 * escalation guard. Mirrors roles.service.ts of the API.
 */
import type { SystemRole } from "@/shared/models/types";
import type { CustomRole, RoleMember, RolesResponse, SystemRoleInfo } from "@/features/foundation/roles/models/types";
import data from "../data/roles.json";
import { badRequest, daysAgo, MockHttpError, notFound, paginate, qs, type Query } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { DEMO_ORG_ID } from "../core/seed";
import { PERMISSIONS, ROLE_INFO, ROLE_ORDER, ROLE_RANK } from "../core/rbac";
import { logAudit } from "../core/logs";
import type { CustomRoleRow, MembershipRow, MockDb } from "../core/tables";
import { rolePermissions } from "../core/views";
import { assertCanManageAccess, assertCanGrantPermissions, assertKnown } from "./permissions/catalog";
import { assertActiveMembers, assignedAt, emit, forgetAssignments, idList, iso, newId, optionalText, recordAssignments, requiredText, summary } from "./users/policy";

const MODULE = "Roles";
const ROLE_KEY_PATTERN = /^[a-z][a-z0-9-]{1,49}$/;
const PERMISSION_KEY_PATTERN = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const RESERVED_KEYS = new Set([...Object.keys(ROLE_INFO).map((r) => r.toLowerCase()), "employee", "organization-admin", "super-admin", "system"]);

/** Base permissions of a system role in this organization (owners always hold every permission). */
export function systemRolePermissions(db: MockDb, organizationId: string, role: SystemRole): string[] {
  if (role === "OWNER") return [...PERMISSIONS];
  const granted = new Set(rolePermissions(db, organizationId)[role] ?? []);
  return PERMISSIONS.filter((p) => granted.has(p));
}

const orgMembers = (db: MockDb, organizationId: string) => db.memberships.filter((m) => m.organizationId === organizationId);

function systemView(db: MockDb, organizationId: string, role: SystemRole): SystemRoleInfo {
  return {
    id: role,
    key: role,
    name: ROLE_INFO[role].name,
    description: ROLE_INFO[role].description,
    rank: ROLE_RANK[role],
    permissions: systemRolePermissions(db, organizationId, role),
    memberCount: orgMembers(db, organizationId).filter((m) => m.role === role && m.status !== "DEACTIVATED").length,
    system: true,
  };
}

export function customRoleView(db: MockDb, r: CustomRoleRow): CustomRole {
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    color: r.color,
    permissions: [...r.permissions].sort(),
    memberCount: orgMembers(db, r.organizationId).filter((m) => m.customRoleIds.includes(r.id)).length,
    system: false,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

const auditRole = (r: CustomRoleRow) => ({ id: r.id, key: r.key, name: r.name, description: r.description, color: r.color, permissions: [...r.permissions].sort() });

function requireRole(ctx: OrgContext, id: string): CustomRoleRow {
  const r = ctx.db.customRoles.find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!r) throw notFound("Role", "ROLE_NOT_FOUND");
  return r;
}

function requireSystemKey(key: string): SystemRole {
  const role = key.toUpperCase() as SystemRole;
  if (!ROLE_ORDER.includes(role)) throw notFound("Role", "ROLE_NOT_FOUND");
  return role;
}

const roleExists = (message: string, field: string) => new MockHttpError(409, "ROLE_EXISTS", message, { field });

function assertNameFree(ctx: OrgContext, name: string, exceptId?: string) {
  const lower = name.toLowerCase();
  if (["owner", "admin", "super admin"].includes(lower) || Object.values(ROLE_INFO).some((r) => r.name.toLowerCase() === lower)) throw roleExists(`"${name}" is a system role name`, "name");
  if (ctx.db.customRoles.some((r) => r.organizationId === ctx.organizationId && r.id !== exceptId && r.name.toLowerCase() === lower)) {
    throw roleExists(`A role named "${name}" already exists`, "name");
  }
}

/** "Support Lead (EU)" → "support-lead-eu" */
function slug(name: string): string {
  let s = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!/^[a-z]/.test(s)) s = `role-${s}`.replace(/-+$/, "");
  return s.slice(0, 44).replace(/-+$/, "") || "role";
}

function freeKey(ctx: OrgContext, base: string): string {
  const taken = new Set([...ctx.db.customRoles.filter((r) => r.organizationId === ctx.organizationId).map((r) => r.key), ...RESERVED_KEYS]);
  if (!taken.has(base) && ROLE_KEY_PATTERN.test(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate) && ROLE_KEY_PATTERN.test(candidate)) return candidate;
  }
}

function parsePermissions(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string" || !PERMISSION_KEY_PATTERN.test(v))) {
    throw badRequest('Each permission must look like "<resource>:<action>"', "VALIDATION_FAILED", { field: "permissions" });
  }
  if (value.length > 500) throw badRequest("Use 500 permissions or fewer", "VALIDATION_FAILED", { field: "permissions" });
  return [...new Set(value as string[])].sort();
}

function parseColor(value: unknown): string | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !HEX.test(value)) throw badRequest("Use a hex colour like #2563EB", "VALIDATION_FAILED", { field: "color" });
  return value.toUpperCase();
}

function createRole(ctx: OrgContext, body: Record<string, unknown>): CustomRole {
  const name = requiredText(body.name, "name", 2, 60, "name");
  const description = optionalText(body.description, "description", 500) ?? null;
  const color = parseColor(body.color) ?? "#2563EB";
  const permissions = body.permissions === undefined ? [] : parsePermissions(body.permissions);
  assertKnown(ctx.db, ctx.organizationId, permissions);
  assertCanGrantPermissions(ctx, permissions);
  assertNameFree(ctx, name);
  let key: string;
  if (typeof body.key === "string" && body.key.trim()) {
    key = body.key.trim().toLowerCase();
    if (!ROLE_KEY_PATTERN.test(key)) throw badRequest("Use 2–50 lower-case letters, digits and dashes, starting with a letter", "VALIDATION_FAILED", { field: "key" });
    if (RESERVED_KEYS.has(key)) throw new MockHttpError(409, "ROLE_KEY_RESERVED", `"${key}" is reserved for system roles`, { field: "key" });
    if (ctx.db.customRoles.some((r) => r.organizationId === ctx.organizationId && r.key === key)) throw roleExists(`A role with the key "${key}" already exists`, "key");
  } else key = freeKey(ctx, slug(name));
  const now = iso();
  const row: CustomRoleRow = { id: newId("role"), organizationId: ctx.organizationId, key, name, description, color, permissions, createdAt: now, updatedAt: now };
  ctx.db.customRoles.push(row);
  logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Role", entityId: row.id, newValue: auditRole(row) });
  emit(ctx, "SECURITY", "role.created", `created role "${row.name}"`, { type: "role", id: row.id });
  return customRoleView(ctx.db, row);
}

function memberRow(db: MockDb, m: MembershipRow, at: string): RoleMember {
  return { ...summary(db, m.userId), membershipId: m.id, role: m.role, status: m.status, jobTitle: m.jobTitle, assignedAt: at };
}

function pageMembers(db: MockDb, rows: { m: MembershipRow; at: string }[], query: Query) {
  const search = qs.str(query, "search")?.toLowerCase();
  const list = rows
    .map(({ m, at }) => memberRow(db, m, at))
    .filter((x) => !search || x.name.toLowerCase().includes(search) || x.email.toLowerCase().includes(search));
  // The API orders role members by when they got the role.
  return paginate(list, { ...query, sort: "assignedAt", order: "asc" }, { sorters: { assignedAt: (x) => x.assignedAt }, defaultSort: "assignedAt" });
}

function routes(r: Router) {
  r.org.get(
    "/roles",
    (ctx): RolesResponse => ({
      system: ROLE_ORDER.map((role) => systemView(ctx.db, ctx.organizationId, role)),
      custom: ctx.db.customRoles
        .filter((x) => x.organizationId === ctx.organizationId)
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((x) => customRoleView(ctx.db, x)),
    }),
    { permission: "role:read" },
  );

  r.org.post("/roles", (ctx) => createRole(ctx, ctx.body), { permission: "role:create" });

  r.org.get("/roles/system/:roleKey", (ctx) => systemView(ctx.db, ctx.organizationId, requireSystemKey(ctx.params.roleKey!)), { permission: "role:read" });

  r.org.get(
    "/roles/system/:roleKey/members",
    (ctx) => {
      const role = requireSystemKey(ctx.params.roleKey!);
      const rows = orgMembers(ctx.db, ctx.organizationId)
        .filter((m) => m.role === role && m.status !== "DEACTIVATED")
        .map((m) => ({ m, at: m.joinedAt ?? m.createdAt }));
      return pageMembers(ctx.db, rows, ctx.query);
    },
    { permission: ["role:read", "member:read"] },
  );

  r.org.get("/roles/:roleId", (ctx) => customRoleView(ctx.db, requireRole(ctx, ctx.params.roleId!)), { permission: "role:read" });

  r.org.patch(
    "/roles/:roleId",
    (ctx): CustomRole => {
      const row = requireRole(ctx, ctx.params.roleId!);
      const body = ctx.body as Record<string, unknown>;
      if (body.key !== undefined && body.key !== row.key) throw new MockHttpError(409, "ROLE_KEY_IMMUTABLE", "A role's key can't be changed", { field: "key" });
      const before = auditRole(row);
      let permissions: string[] | undefined;
      if (body.permissions !== undefined) {
        permissions = parsePermissions(body.permissions);
        const added = permissions.filter((p) => !row.permissions.includes(p));
        assertKnown(ctx.db, ctx.organizationId, added);
        assertCanGrantPermissions(ctx, added);
      }
      const name = body.name !== undefined ? requiredText(body.name, "name", 2, 60, "name") : undefined;
      if (name !== undefined && name.toLowerCase() !== row.name.toLowerCase()) assertNameFree(ctx, name, row.id);
      const description = optionalText(body.description, "description", 500);
      const color = parseColor(body.color);
      if (name !== undefined) row.name = name;
      if (description !== undefined) row.description = description;
      if (color !== undefined) row.color = color;
      if (permissions !== undefined) row.permissions = permissions;
      row.updatedAt = iso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Role", entityId: row.id, oldValue: before, newValue: auditRole(row) });
      emit(ctx, "SECURITY", "role.updated", `updated role "${row.name}"`, { type: "role", id: row.id });
      return customRoleView(ctx.db, row);
    },
    { permission: "role:update" },
  );

  r.org.post(
    "/roles/:roleId/duplicate",
    (ctx) => {
      const source = requireRole(ctx, ctx.params.roleId!);
      let name = typeof ctx.body.name === "string" && ctx.body.name.trim() ? ctx.body.name.trim() : "";
      if (!name) {
        const taken = new Set(ctx.db.customRoles.filter((x) => x.organizationId === ctx.organizationId).map((x) => x.name.toLowerCase()));
        name = `${source.name} (copy)`.slice(0, 60);
        for (let i = 2; taken.has(name.toLowerCase()); i++) name = `${source.name.slice(0, 50)} (copy ${i})`;
      }
      return createRole(ctx, { name, description: source.description, color: source.color, permissions: source.permissions });
    },
    { permission: "role:create" },
  );

  r.org.delete(
    "/roles/:roleId",
    (ctx) => {
      const row = requireRole(ctx, ctx.params.roleId!);
      const members = orgMembers(ctx.db, ctx.organizationId).filter((m) => m.customRoleIds.includes(row.id));
      for (const m of members) m.customRoleIds = m.customRoleIds.filter((id) => id !== row.id);
      forgetAssignments(ctx.db, ctx.organizationId, { roleId: row.id });
      ctx.db.customRoles = ctx.db.customRoles.filter((x) => x.id !== row.id);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "Role", entityId: row.id, oldValue: auditRole(row) });
      emit(ctx, "SECURITY", "role.deleted", `deleted role "${row.name}"`, { type: "role", id: row.id }, { members: members.length });
      return { success: true };
    },
    { permission: "role:delete" },
  );

  r.org.get(
    "/roles/:roleId/members",
    (ctx) => {
      const row = requireRole(ctx, ctx.params.roleId!);
      const rows = orgMembers(ctx.db, ctx.organizationId)
        .filter((m) => m.customRoleIds.includes(row.id))
        .map((m) => ({ m, at: assignedAt(ctx.db, m, row.id) }));
      return pageMembers(ctx.db, rows, ctx.query);
    },
    { permission: ["role:read", "member:read"] },
  );

  r.org.post(
    "/roles/:roleId/members",
    (ctx) => {
      const row = requireRole(ctx, ctx.params.roleId!);
      const userIds = idList(ctx.body.userIds, "userIds", { min: 1, max: 500 });
      assertActiveMembers(ctx, userIds);
      assertCanGrantPermissions(ctx, row.permissions);
      const memberships = orgMembers(ctx.db, ctx.organizationId).filter((m) => userIds.includes(m.userId));
      for (const m of memberships) assertCanManageAccess(ctx, m.role);
      const toAssign = memberships.filter((m) => !m.customRoleIds.includes(row.id));
      const now = iso();
      for (const m of toAssign) {
        m.customRoleIds = [...m.customRoleIds, row.id];
        m.updatedAt = now;
        recordAssignments(ctx.db, ctx.organizationId, m.userId, [row.id], now);
        const who = summary(ctx.db, m.userId);
        logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "UserRole", entityId: `${row.id}:${m.userId}`, newValue: { userId: m.userId, roleId: row.id, role: row.name } });
        emit(ctx, "SECURITY", "role.assigned", `gave ${who.email} the role "${row.name}"`, { type: "user", id: m.userId }, { roleId: row.id });
      }
      return { assigned: toAssign.length, skipped: userIds.length - toAssign.length, role: customRoleView(ctx.db, row) };
    },
    { permission: "member:update-role" },
  );

  r.org.delete(
    "/roles/:roleId/members/:userId",
    (ctx) => {
      const row = requireRole(ctx, ctx.params.roleId!);
      const userId = ctx.params.userId!;
      const m = orgMembers(ctx.db, ctx.organizationId).find((x) => x.userId === userId && x.customRoleIds.includes(row.id));
      if (!m) throw notFound("Role assignment", "ROLE_ASSIGNMENT_NOT_FOUND");
      assertCanManageAccess(ctx, m.role);
      m.customRoleIds = m.customRoleIds.filter((id) => id !== row.id);
      m.updatedAt = iso();
      forgetAssignments(ctx.db, ctx.organizationId, { userId, roleId: row.id });
      const who = summary(ctx.db, userId);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "UserRole", entityId: `${row.id}:${userId}`, oldValue: { userId, roleId: row.id, role: row.name } });
      emit(ctx, "SECURITY", "role.unassigned", `removed the role "${row.name}" from ${who.email}`, { type: "user", id: userId }, { roleId: row.id });
      return { success: true };
    },
    { permission: "member:update-role" },
  );
}

interface SeedRole {
  id: string;
  key: string;
  name: string;
  description: string;
  color: string;
  permissions: string[];
  members: string[];
  createdDaysAgo: number;
}

function seed(db: MockDb) {
  if (!db.organizations.some((o) => o.id === DEMO_ORG_ID)) return;
  const seedData = data as unknown as { roles: SeedRole[]; extraPermissions: Record<string, string[]> };
  for (const r of seedData.roles) {
    if (db.customRoles.some((x) => x.id === r.id)) continue;
    db.customRoles.push({
      id: r.id,
      organizationId: DEMO_ORG_ID,
      key: r.key,
      name: r.name,
      description: r.description,
      color: r.color,
      permissions: [...r.permissions].sort(),
      createdAt: daysAgo(r.createdDaysAgo),
      updatedAt: daysAgo(Math.max(1, Math.floor(r.createdDaysAgo / 5))),
    });
    r.members.forEach((userId, i) => {
      const m = db.memberships.find((x) => x.organizationId === DEMO_ORG_ID && x.userId === userId);
      if (!m || m.customRoleIds.includes(r.id)) return;
      m.customRoleIds.push(r.id);
      recordAssignments(db, DEMO_ORG_ID, userId, [r.id], daysAgo(r.createdDaysAgo - 2 - i * 3));
    });
  }
  for (const [roleId, extra] of Object.entries(seedData.extraPermissions)) {
    const role = db.customRoles.find((x) => x.id === roleId);
    if (role) role.permissions = [...new Set([...role.permissions, ...extra])].sort();
  }
}

const mockModule: MockModule = { name: "roles", seed, routes };

export { mockModule as module };
