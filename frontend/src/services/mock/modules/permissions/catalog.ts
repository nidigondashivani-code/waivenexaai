/**
 * The permission catalog of one organization (system permissions + custom ones) and the two guards
 * every role / permission change obeys. Mirrors permission-catalog.service.ts of the API.
 */
import type { SystemRole } from "@/shared/models/types";
import type { CatalogEntry, CatalogGroup } from "@/features/foundation/permissions/models/types";
import { badRequest, MockHttpError } from "@/services/mock/http";
import type { OrgContext } from "@/services/mock/router";
import { isSystemPermission, PERMISSION_ACTIONS, PERMISSION_CATALOG, ROLE_INFO, ROLE_RANK } from "@/services/mock/core/rbac";
import { table, type MockDb } from "@/services/mock/core/tables";

export interface CustomPermissionRow {
  id: string;
  organizationId: string;
  key: string;
  name: string;
  module: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
}

export const customPermissionTable = (db: MockDb) => table<CustomPermissionRow>(db, "customPermissions");

const actionOf = (key: string): string | null => {
  const action = key.split(":")[1] ?? "";
  return (PERMISSION_ACTIONS as readonly string[]).includes(action) ? action : null;
};

export const SYSTEM_ENTRIES: CatalogEntry[] = PERMISSION_CATALOG.map((p) => ({
  key: p.key,
  name: p.name,
  module: p.module,
  description: p.description,
  system: true,
  action: actionOf(p.key),
  id: null,
}));

export function customPermissions(db: MockDb, organizationId: string): CustomPermissionRow[] {
  return customPermissionTable(db)
    .filter((p) => p.organizationId === organizationId)
    .sort((a, b) => a.module.localeCompare(b.module) || a.key.localeCompare(b.key));
}

export function catalogEntries(db: MockDb, organizationId: string): CatalogEntry[] {
  return [
    ...SYSTEM_ENTRIES,
    ...customPermissions(db, organizationId).map((p) => ({
      key: p.key,
      name: p.name,
      module: p.module,
      description: p.description,
      system: false,
      action: actionOf(p.key),
      id: p.id,
    })),
  ];
}

/** System modules first (catalog order), custom permissions of a system module appended, then custom modules A–Z. */
export function groupEntries(entries: CatalogEntry[]): CatalogGroup[] {
  const groups = new Map<string, CatalogEntry[]>();
  const systemModules = new Set(SYSTEM_ENTRIES.map((e) => e.module));
  for (const e of entries.filter((x) => x.system)) groups.set(e.module, [...(groups.get(e.module) ?? []), e]);
  const custom = entries.filter((x) => !x.system).sort((a, b) => a.module.localeCompare(b.module) || a.key.localeCompare(b.key));
  for (const e of custom.filter((x) => systemModules.has(x.module))) groups.get(e.module)!.push(e);
  for (const e of custom.filter((x) => !systemModules.has(x.module))) groups.set(e.module, [...(groups.get(e.module) ?? []), e]);
  return [...groups].map(([module, permissions]) => ({ module, permissions }));
}

/** 400 UNKNOWN_PERMISSION unless every key is a system or organization permission. */
export function assertKnown(db: MockDb, organizationId: string, keys: Iterable<string>) {
  const custom = new Set(customPermissions(db, organizationId).map((p) => p.key));
  const unknown = [...new Set(keys)].filter((k) => !isSystemPermission(k) && !custom.has(k));
  if (unknown.length) {
    throw badRequest(`Unknown permission${unknown.length > 1 ? "s" : ""}: ${unknown.join(", ")}`, "UNKNOWN_PERMISSION", { permissions: unknown });
  }
}

/**
 * Privilege-escalation guard: the caller must hold every permission granted. Owners may grant
 * anything; admins may also grant custom permissions (no base role holds them).
 */
export function assertCanGrantPermissions(ctx: OrgContext, keys: Iterable<string>) {
  const role = ctx.membership.role;
  if (role === "OWNER") return;
  const adminForCustom = ROLE_RANK[role] >= ROLE_RANK.ADMIN;
  const missing = [...new Set(keys)].filter((k) => !ctx.permissions.has(k) && !(adminForCustom && !isSystemPermission(k)));
  if (missing.length) {
    throw new MockHttpError(403, "PERMISSION_ESCALATION", `You can't grant permissions you don't have yourself: ${missing.join(", ")}`, { permissions: missing });
  }
}

/** Hierarchy guard: you can't change the access of someone whose base role outranks yours. */
export function assertCanManageAccess(ctx: OrgContext, target: SystemRole) {
  if (ROLE_RANK[ctx.membership.role] >= ROLE_RANK[target]) return;
  throw new MockHttpError(403, "ROLE_HIERARCHY", `You can't change the access of a ${ROLE_INFO[target].name}`);
}
