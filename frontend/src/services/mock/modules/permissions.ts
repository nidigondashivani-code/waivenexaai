/**
 * Mock Permissions module (`/organizations/:orgId/permissions…`): the catalog (system + custom
 * permissions), custom permission CRUD, the roles × permissions matrix and per-user ALLOW / DENY
 * overrides with effective permissions and their sources. Mirrors permissions.service.ts of the API.
 *
 * Difference from the API, on purpose: the matrix also edits the base system roles (ADMIN, MANAGER,
 * MEMBER, VIEWER) through the organization's `rolePermissions()` singleton, so changes made there
 * change real effective permissions everywhere in the mock. The OWNER row always stays full.
 */
import type { SystemRole } from "@/shared/models/types";
import type {
  CustomPermission,
  EffectivePermissions,
  MatrixRole,
  OverrideEffect,
  PermissionCatalog,
  PermissionMatrix,
  PermissionSource,
} from "@/features/foundation/permissions/models/types";
import data from "../data/permissions.json";
import { badRequest, daysAgo, MockHttpError, notFound, qs } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { DEMO_ORG_ID } from "../core/seed";
import { isSystemPermission, ROLE_INFO, ROLE_ORDER } from "../core/rbac";
import { logAudit } from "../core/logs";
import { table, type MembershipRow, type MockDb } from "../core/tables";
import { effectivePermissions, rolePermissions } from "../core/views";
import {
  assertCanGrantPermissions,
  assertCanManageAccess,
  assertKnown,
  catalogEntries,
  customPermissions,
  customPermissionTable,
  groupEntries,
  type CustomPermissionRow,
} from "./permissions/catalog";
import { systemRolePermissions } from "./roles";
import { assignedAt, emit, iso, newId, optionalText, requiredText, summary } from "./users/policy";

const MODULE = "Permissions";
const PERMISSION_KEY_PATTERN = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/;

/* ── override metadata (membership.allow / deny hold the overrides themselves) ── */

interface OverrideMetaRow {
  id: string;
  organizationId: string;
  userId: string;
  permission: string;
  createdAt: string;
}

const overrideMeta = (db: MockDb) => table<OverrideMetaRow>(db, "permissionOverrides");

function metaFor(db: MockDb, m: MembershipRow, permission: string): OverrideMetaRow {
  return (
    overrideMeta(db).find((o) => o.organizationId === m.organizationId && o.userId === m.userId && o.permission === permission) ?? {
      id: `ovr_${m.id}_${permission}`,
      organizationId: m.organizationId,
      userId: m.userId,
      permission,
      createdAt: m.updatedAt,
    }
  );
}

function forgetMeta(db: MockDb, organizationId: string, filter: { userId?: string; permission?: string }) {
  const rows = overrideMeta(db);
  for (let i = rows.length - 1; i >= 0; i--) {
    const o = rows[i]!;
    if (o.organizationId === organizationId && (!filter.userId || o.userId === filter.userId) && (!filter.permission || o.permission === filter.permission)) rows.splice(i, 1);
  }
}

/* ── views ───────────────────────────────────────────────────────────── */

function customView(db: MockDb, p: CustomPermissionRow): CustomPermission {
  return {
    id: p.id,
    key: p.key,
    name: p.name,
    module: p.module,
    description: p.description,
    roleCount: db.customRoles.filter((r) => r.organizationId === p.organizationId && r.permissions.includes(p.key)).length,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

function catalog(db: MockDb, organizationId: string): PermissionCatalog {
  const groups = groupEntries(catalogEntries(db, organizationId));
  const all = groups.flatMap((g) => g.permissions);
  return { groups, total: all.length, systemCount: all.filter((p) => p.system).length, customCount: all.filter((p) => !p.system).length };
}

function matrix(db: MockDb, organizationId: string): PermissionMatrix {
  const entries = catalogEntries(db, organizationId);
  const known = new Set(entries.map((e) => e.key));
  const roles: MatrixRole[] = [
    ...ROLE_ORDER.map((r) => ({
      id: r,
      key: r,
      name: ROLE_INFO[r].name,
      description: ROLE_INFO[r].description,
      color: null,
      system: true,
      editable: r !== "OWNER",
      permissions: systemRolePermissions(db, organizationId, r).filter((p) => known.has(p)),
    })),
    ...db.customRoles
      .filter((r) => r.organizationId === organizationId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ id: r.id, key: r.key, name: r.name, description: r.description, color: r.color, system: false, editable: true, permissions: [...r.permissions].sort() })),
  ];
  return { groups: groupEntries(entries), roles };
}

function requireMember(ctx: OrgContext, userId: string): MembershipRow {
  const m = ctx.db.memberships.find((x) => x.organizationId === ctx.organizationId && x.userId === userId && x.status !== "DEACTIVATED");
  if (!m) throw notFound("Member", "MEMBER_NOT_FOUND");
  return m;
}

function effective(db: MockDb, m: MembershipRow): EffectivePermissions {
  const entries = catalogEntries(db, m.organizationId);
  const known = new Map(entries.map((e) => [e.key, e]));
  const base = new Set(systemRolePermissions(db, m.organizationId, m.role));
  const roles = m.customRoleIds.flatMap((id) => {
    const r = db.customRoles.find((x) => x.id === id);
    return r ? [r] : [];
  });
  const granted = new Set(effectivePermissions(db, m));
  const permissions = entries.map((e) => {
    const sources: PermissionSource[] = [];
    if (base.has(e.key)) sources.push("BASE_ROLE");
    const viaRoles = roles.filter((r) => r.permissions.includes(e.key)).map((r) => r.name);
    if (viaRoles.length) sources.push("CUSTOM_ROLE");
    if (m.allow.includes(e.key)) sources.push("ALLOW");
    if (m.deny.includes(e.key)) sources.push("DENY");
    return { ...e, granted: granted.has(e.key), sources, roles: viaRoles };
  });
  const overrides = [
    ...m.allow.map((p) => ({ p, effect: "ALLOW" as OverrideEffect })),
    ...m.deny.map((p) => ({ p, effect: "DENY" as OverrideEffect })),
  ]
    .map(({ p, effect }) => {
      const meta = metaFor(db, m, p);
      return { id: meta.id, permission: p, effect, name: known.get(p)?.name ?? p, module: known.get(p)?.module ?? null, createdAt: meta.createdAt };
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return {
    user: summary(db, m.userId),
    membershipId: m.id,
    role: m.role,
    roleName: ROLE_INFO[m.role].name,
    status: m.status,
    restrictable: m.role !== "OWNER",
    customRoles: roles.map((r) => ({ id: r.id, key: r.key, name: r.name, color: r.color, assignedAt: assignedAt(db, m, r.id) })),
    overrides,
    grantedCount: permissions.filter((p) => p.granted).length,
    permissions,
  };
}

function requireCustom(ctx: OrgContext, id: string): CustomPermissionRow {
  const p = customPermissionTable(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!p) throw notFound("Permission", "PERMISSION_NOT_FOUND");
  return p;
}

const auditPermission = (p: CustomPermissionRow) => ({ id: p.id, key: p.key, name: p.name, module: p.module, description: p.description });

/* ── routes ──────────────────────────────────────────────────────────── */

function routes(r: Router) {
  r.org.get("/permissions", (ctx) => catalog(ctx.db, ctx.organizationId), { permission: "role:read" });

  r.org.get("/permissions/matrix", (ctx) => matrix(ctx.db, ctx.organizationId), { permission: "role:read" });

  r.org.put(
    "/permissions/matrix",
    (ctx) => {
      const raw: unknown = ctx.body.changes;
      if (!Array.isArray(raw)) throw badRequest("changes must be a list", "VALIDATION_FAILED", { field: "changes" });
      const changes = raw.map((c) => {
        const x = c as { roleId?: unknown; permission?: unknown; granted?: unknown };
        if (typeof x.roleId !== "string" || typeof x.permission !== "string" || typeof x.granted !== "boolean") {
          throw badRequest("Each change needs roleId, permission and granted", "VALIDATION_FAILED", { field: "changes" });
        }
        return { roleId: x.roleId, permission: x.permission, granted: x.granted };
      });
      const roleIds = [...new Set(changes.map((c) => c.roleId))];
      if (roleIds.includes("OWNER")) throw badRequest("The Owner role always has every permission", "ROLE_NOT_EDITABLE", { roleIds: ["OWNER"] });
      const systemIds = roleIds.filter((id): id is SystemRole => (ROLE_ORDER as string[]).includes(id));
      const customRows = ctx.db.customRoles.filter((x) => x.organizationId === ctx.organizationId && roleIds.includes(x.id));
      const missing = roleIds.filter((id) => !systemIds.includes(id as SystemRole) && !customRows.some((x) => x.id === id));
      if (missing.length) throw badRequest("Only roles of this organization can be edited", "ROLE_NOT_FOUND", { roleIds: missing });
      for (const role of systemIds) assertCanManageAccess(ctx, role);
      const grants = changes.filter((c) => c.granted).map((c) => c.permission);
      assertKnown(ctx.db, ctx.organizationId, grants);
      assertCanGrantPermissions(ctx, grants);
      // Base roles only hold system permissions (custom ones are granted through custom roles).
      const customOnSystem = changes.filter((c) => c.granted && systemIds.includes(c.roleId as SystemRole) && !isSystemPermission(c.permission));
      if (customOnSystem.length) {
        throw badRequest("Custom permissions are granted through custom roles, not base roles", "VALIDATION_FAILED", { permissions: customOnSystem.map((c) => c.permission) });
      }

      const apply = (current: string[], roleId: string) => {
        const next = new Set(current);
        for (const c of changes.filter((x) => x.roleId === roleId)) {
          if (c.granted) next.add(c.permission);
          else next.delete(c.permission);
        }
        return [...next].sort();
      };
      const matrixRoles = rolePermissions(ctx.db, ctx.organizationId);
      for (const role of systemIds) {
        const before = [...(matrixRoles[role] ?? [])].sort();
        const after = apply(before, role);
        if (before.join() === after.join()) continue;
        matrixRoles[role] = after;
        logAudit(ctx, { module: "Roles", action: "UPDATE", entityType: "SystemRole", entityId: role, oldValue: { id: role, permissions: before }, newValue: { id: role, permissions: after } });
        emit(ctx, "SECURITY", "role.updated", `updated role "${ROLE_INFO[role].name}"`, { type: "role", id: role });
      }
      for (const row of customRows) {
        const before = [...row.permissions].sort();
        const after = apply(before, row.id);
        if (before.join() === after.join()) continue;
        row.permissions = after;
        row.updatedAt = iso();
        logAudit(ctx, { module: "Roles", action: "UPDATE", entityType: "Role", entityId: row.id, oldValue: { id: row.id, permissions: before }, newValue: { id: row.id, permissions: after } });
        emit(ctx, "SECURITY", "role.updated", `updated role "${row.name}"`, { type: "role", id: row.id });
      }
      return matrix(ctx.db, ctx.organizationId);
    },
    { permission: "role:update" },
  );

  r.org.get("/permissions/custom", (ctx) => ({ items: customPermissions(ctx.db, ctx.organizationId).map((p) => customView(ctx.db, p)) }), { permission: "role:read" });

  r.org.post(
    "/permissions/custom",
    (ctx): CustomPermission => {
      const body = ctx.body as Record<string, unknown>;
      const key = typeof body.key === "string" ? body.key.trim().toLowerCase() : "";
      if (!PERMISSION_KEY_PATTERN.test(key)) {
        throw badRequest('Use "<resource>:<action>" with lower-case letters, digits and dashes, e.g. reports:approve', "VALIDATION_FAILED", { field: "key" });
      }
      const name = requiredText(body.name, "name", 2, 80, "name");
      const moduleName = requiredText(body.module, "module", 2, 60, "module");
      const description = optionalText(body.description, "description", 500) ?? null;
      if (isSystemPermission(key)) throw new MockHttpError(409, "PERMISSION_RESERVED", `"${key}" is a system permission`, { field: "key" });
      if (customPermissions(ctx.db, ctx.organizationId).some((p) => p.key === key)) {
        throw new MockHttpError(409, "PERMISSION_EXISTS", `A permission "${key}" already exists`, { field: "key" });
      }
      const now = iso();
      const row: CustomPermissionRow = { id: newId("perm"), organizationId: ctx.organizationId, key, name, module: moduleName, description, createdAt: now, updatedAt: now };
      customPermissionTable(ctx.db).push(row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Permission", entityId: row.id, newValue: auditPermission(row) });
      emit(ctx, "SECURITY", "permission.created", `created permission ${row.key}`, { type: "permission", id: row.id });
      return customView(ctx.db, row);
    },
    { permission: "role:create" },
  );

  r.org.patch(
    "/permissions/custom/:permissionId",
    (ctx): CustomPermission => {
      const row = requireCustom(ctx, ctx.params.permissionId!);
      const body = ctx.body as Record<string, unknown>;
      const before = auditPermission(row);
      if (body.name !== undefined) row.name = requiredText(body.name, "name", 2, 80, "name");
      if (body.module !== undefined) row.module = requiredText(body.module, "module", 2, 60, "module");
      const description = optionalText(body.description, "description", 500);
      if (description !== undefined) row.description = description;
      row.updatedAt = iso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Permission", entityId: row.id, oldValue: before, newValue: auditPermission(row) });
      emit(ctx, "SECURITY", "permission.updated", `updated permission ${row.key}`, { type: "permission", id: row.id });
      return customView(ctx.db, row);
    },
    { permission: "role:update" },
  );

  r.org.delete(
    "/permissions/custom/:permissionId",
    (ctx) => {
      const row = requireCustom(ctx, ctx.params.permissionId!);
      const roles = ctx.db.customRoles.filter((x) => x.organizationId === ctx.organizationId && x.permissions.includes(row.key));
      for (const role of roles) role.permissions = role.permissions.filter((k) => k !== row.key);
      for (const m of ctx.db.memberships) {
        if (m.organizationId !== ctx.organizationId) continue;
        m.allow = m.allow.filter((k) => k !== row.key);
        m.deny = m.deny.filter((k) => k !== row.key);
      }
      forgetMeta(ctx.db, ctx.organizationId, { permission: row.key });
      const rows = customPermissionTable(ctx.db);
      rows.splice(rows.indexOf(row), 1);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "Permission", entityId: row.id, oldValue: auditPermission(row) });
      emit(ctx, "SECURITY", "permission.deleted", `deleted permission ${row.key}`, { type: "permission", id: row.id }, { roles: roles.length });
      return { success: true };
    },
    { permission: "role:delete" },
  );

  r.org.get("/permissions/users/:userId", (ctx) => effective(ctx.db, requireMember(ctx, ctx.params.userId!)), { permission: ["role:read", "member:read"] });

  r.org.put(
    "/permissions/users/:userId/overrides",
    (ctx) => {
      const m = requireMember(ctx, ctx.params.userId!);
      const permission = typeof ctx.body.permission === "string" ? ctx.body.permission.trim() : "";
      const effect = ctx.body.effect as OverrideEffect;
      if (!permission) throw badRequest("Choose a permission", "VALIDATION_FAILED", { field: "permission" });
      if (effect !== "ALLOW" && effect !== "DENY") throw badRequest("effect must be ALLOW or DENY", "VALIDATION_FAILED", { field: "effect" });
      if (m.role === "OWNER") throw badRequest("The owner's permissions can't be overridden", "OWNER_NOT_RESTRICTABLE");
      assertCanManageAccess(ctx, m.role);
      assertKnown(ctx.db, ctx.organizationId, [permission]);
      // Granting needs the permission yourself; so does taking it away (no blind restrictions).
      assertCanGrantPermissions(ctx, [permission]);

      const previous: OverrideEffect | null = m.allow.includes(permission) ? "ALLOW" : m.deny.includes(permission) ? "DENY" : null;
      m.allow = m.allow.filter((p) => p !== permission);
      m.deny = m.deny.filter((p) => p !== permission);
      (effect === "ALLOW" ? m.allow : m.deny).push(permission);
      m.updatedAt = iso();
      const metaRows = overrideMeta(ctx.db);
      let meta = metaRows.find((o) => o.organizationId === ctx.organizationId && o.userId === m.userId && o.permission === permission);
      if (!meta) {
        meta = { id: newId("ovr"), organizationId: ctx.organizationId, userId: m.userId, permission, createdAt: iso() };
        metaRows.push(meta);
      }
      const value = { id: meta.id, userId: m.userId, permission, effect };
      if (previous) logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "UserPermission", entityId: meta.id, oldValue: { ...value, effect: previous }, newValue: value });
      else logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "UserPermission", entityId: meta.id, newValue: value });
      const who = summary(ctx.db, m.userId);
      emit(ctx, "SECURITY", "user.permission_overridden", `${effect === "DENY" ? "denied" : "allowed"} ${permission} for ${who.email}`, { type: "user", id: m.userId }, { permission, effect });
      return effective(ctx.db, m);
    },
    { permission: "member:update-role" },
  );

  r.org.delete(
    "/permissions/users/:userId/overrides",
    (ctx) => {
      const m = requireMember(ctx, ctx.params.userId!);
      const permission = qs.str(ctx.query, "permission") ?? "";
      assertCanManageAccess(ctx, m.role);
      const effect: OverrideEffect | null = m.allow.includes(permission) ? "ALLOW" : m.deny.includes(permission) ? "DENY" : null;
      if (!effect) throw notFound("Override", "OVERRIDE_NOT_FOUND");
      // Removing a DENY gives the permission back: same rule as granting it.
      if (effect === "DENY") assertCanGrantPermissions(ctx, [permission]);
      const meta = metaFor(ctx.db, m, permission);
      m.allow = m.allow.filter((p) => p !== permission);
      m.deny = m.deny.filter((p) => p !== permission);
      m.updatedAt = iso();
      forgetMeta(ctx.db, ctx.organizationId, { userId: m.userId, permission });
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "UserPermission", entityId: meta.id, oldValue: { id: meta.id, userId: m.userId, permission, effect } });
      const who = summary(ctx.db, m.userId);
      emit(ctx, "SECURITY", "user.permission_override_removed", `removed the ${permission} override of ${who.email}`, { type: "user", id: m.userId }, { permission, effect });
      return effective(ctx.db, m);
    },
    { permission: "member:update-role" },
  );
}

/* ── seed ────────────────────────────────────────────────────────────── */

interface PermissionsSeed {
  customPermissions: { id: string; key: string; name: string; module: string; description: string; createdDaysAgo: number }[];
  overrides: { userId: string; permission: string; effect?: OverrideEffect; daysAgo: number }[];
}

function seed(db: MockDb) {
  if (!db.organizations.some((o) => o.id === DEMO_ORG_ID)) return;
  const s = data as unknown as PermissionsSeed;
  const rows = customPermissionTable(db);
  for (const p of s.customPermissions) {
    if (rows.some((x) => x.id === p.id)) continue;
    rows.push({ id: p.id, organizationId: DEMO_ORG_ID, key: p.key, name: p.name, module: p.module, description: p.description, createdAt: daysAgo(p.createdDaysAgo), updatedAt: daysAgo(Math.max(1, p.createdDaysAgo - 10)) });
  }
  for (const o of s.overrides) {
    const m = db.memberships.find((x) => x.organizationId === DEMO_ORG_ID && x.userId === o.userId);
    if (!m) continue;
    if (o.effect === "ALLOW" && !m.allow.includes(o.permission)) m.allow.push(o.permission);
    if (o.effect === "DENY" && !m.deny.includes(o.permission)) m.deny.push(o.permission);
    if (m.allow.includes(o.permission) || m.deny.includes(o.permission)) {
      overrideMeta(db).push({ id: `ovr_${m.id}_${o.permission.replace(/[^a-z0-9]/g, "_")}`, organizationId: DEMO_ORG_ID, userId: o.userId, permission: o.permission, createdAt: daysAgo(o.daysAgo) });
    }
  }
}

const mockModule: MockModule = { name: "permissions", seed, routes };

export { mockModule as module };
