/**
 * Rules shared by the people & access modules (users, departments, teams, roles, permissions):
 * the role hierarchy, "never leave the organization without an owner", membership checks and the
 * activity-log helper. Mirrors apps/api/src/modules/organization/users/member-policy.ts.
 */
import type { SystemRole, UserSummary } from "@/shared/models/types";
import { badRequest, conflict, forbidden, MockHttpError, uid } from "@/services/mock/http";
import type { OrgContext } from "@/services/mock/router";
import { isSystemPermission, ROLE_INFO, ROLE_RANK } from "@/services/mock/core/rbac";
import { logActivity } from "@/services/mock/core/logs";
import type { ActivityCategory } from "@/modules/foundation/activity/models/types";
import { table, type MembershipRow, type MockDb } from "@/services/mock/core/tables";
import { account } from "@/services/mock/core/views";

/** New row ids are UUIDs (like the real API), so the forms' `z.string().uuid()` checks accept them. */
export function newId(prefix: string): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : uid(prefix);
}

export const roleName = (role: SystemRole) => ROLE_INFO[role].name;
export const rankOf = (role: SystemRole) => ROLE_RANK[role] ?? 0;

/** You may only manage people at or below your own rank. */
export function assertCanManage(ctx: OrgContext, target: SystemRole) {
  if (rankOf(target) > rankOf(ctx.membership.role)) {
    throw forbidden(`Only someone with the ${roleName(target)} role or higher can manage this person`, "ROLE_HIERARCHY");
  }
}

/** You can't grant a role above your own. */
export function assertCanGrant(ctx: OrgContext, role: SystemRole) {
  if (rankOf(role) > rankOf(ctx.membership.role)) {
    throw forbidden(`You can't grant the ${roleName(role)} role: it is above your own`, "ROLE_HIERARCHY");
  }
}

export function assertNotSelf(ctx: OrgContext, userId: string, action: string) {
  if (ctx.membership.userId === userId) throw forbidden(`You can't ${action} yourself`, "CANNOT_MODIFY_SELF");
}

export const lastOwner = (action: string) =>
  conflict(`This is the organization's only owner. Make someone else an owner before you ${action}.`, "LAST_OWNER");

export const activeOwners = (db: MockDb, organizationId: string) =>
  db.memberships.filter((m) => m.organizationId === organizationId && m.role === "OWNER" && m.status === "ACTIVE").length;

/** Throws 400 MEMBER_NOT_FOUND unless every id is an ACTIVE member of the organization. */
export function assertActiveMembers(ctx: OrgContext, userIds: (string | null | undefined)[]) {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))];
  const missing = ids.filter(
    (id) => !ctx.db.memberships.some((m) => m.organizationId === ctx.organizationId && m.userId === id && m.status === "ACTIVE"),
  );
  if (missing.length) throw badRequest("Some people are not active members of this organization", "MEMBER_NOT_FOUND", { userIds: missing });
}

/** A string array from the body (400 when it isn't one). */
export function idList(value: unknown, field: string, { min = 0, max = 1000 } = {}): string[] {
  if (!Array.isArray(value) || value.some((v) => typeof v !== "string")) throw badRequest(`${field} must be a list of ids`, "VALIDATION_FAILED", { field });
  const ids = [...new Set(value as string[])];
  if (ids.length < min) throw badRequest(`Select at least ${min}`, "VALIDATION_FAILED", { field });
  if (ids.length > max) throw badRequest(`Select at most ${max}`, "VALIDATION_FAILED", { field });
  return ids;
}

/** Optional trimmed text: undefined = untouched, "" / null = clear. */
export function optionalText(value: unknown, field: string, max: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") throw badRequest(`${field} must be text`, "VALIDATION_FAILED", { field });
  const s = value.trim();
  if (s.length > max) throw badRequest(`Use ${max} characters or fewer`, "VALIDATION_FAILED", { field });
  return s === "" ? null : s;
}

/** Required trimmed text of `min`–`max` characters. */
export function requiredText(value: unknown, field: string, min: number, max: number, label = field): string {
  const s = typeof value === "string" ? value.trim() : "";
  if (s.length < min) throw badRequest(min <= 1 ? `Enter a ${label}` : `Use at least ${min} characters for the ${label}`, "VALIDATION_FAILED", { field });
  if (s.length > max) throw badRequest(`Use ${max} characters or fewer`, "VALIDATION_FAILED", { field });
  return s;
}

export function summary(db: MockDb, userId: string): UserSummary {
  const a = account(db, userId);
  return a ? { id: a.id, name: a.name, email: a.email, avatarUrl: a.avatarUrl } : { id: userId, name: "Unknown user", email: "", avatarUrl: null };
}

export const membershipIn = (db: MockDb, organizationId: string, userId: string): MembershipRow | undefined =>
  db.memberships.find((m) => m.organizationId === organizationId && m.userId === userId);

/** Activity entry phrased like the API's event catalog: "<actor> invited x@y.com as Employee". */
export function emit(
  ctx: OrgContext,
  category: ActivityCategory,
  action: string,
  text: string,
  target: { type: string; id: string } | null,
  metadata?: Record<string, unknown>,
) {
  logActivity(ctx, { category, action, description: `${ctx.actor.user?.name ?? ctx.actor.label} ${text}`, target, metadata: metadata ?? null });
}

/** The code and message of a mock error (for bulk results). */
export function errorBody(err: unknown): { code: string; message: string } {
  if (err instanceof MockHttpError) return { code: err.code, message: err.message };
  return { code: "ERROR", message: (err as Error)?.message ?? "Something went wrong" };
}

export const iso = () => new Date().toISOString();

/* ── custom-role assignment times (membership.customRoleIds holds the assignment itself) ── */

interface RoleAssignmentRow {
  organizationId: string;
  roleId: string;
  userId: string;
  assignedAt: string;
}

const assignments = (db: MockDb) => table<RoleAssignmentRow>(db, "roleAssignments");

export function recordAssignments(db: MockDb, organizationId: string, userId: string, roleIds: string[], at = iso()) {
  const rows = assignments(db);
  for (const roleId of roleIds) {
    const existing = rows.find((r) => r.organizationId === organizationId && r.roleId === roleId && r.userId === userId);
    if (existing) existing.assignedAt = at;
    else rows.push({ organizationId, roleId, userId, assignedAt: at });
  }
}

export function forgetAssignments(db: MockDb, organizationId: string, filter: { userId?: string; roleId?: string }) {
  const rows = assignments(db);
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]!;
    if (r.organizationId === organizationId && (!filter.userId || r.userId === filter.userId) && (!filter.roleId || r.roleId === filter.roleId)) rows.splice(i, 1);
  }
}

export function assignedAt(db: MockDb, m: MembershipRow, roleId: string): string {
  return (
    assignments(db).find((r) => r.organizationId === m.organizationId && r.roleId === roleId && r.userId === m.userId)?.assignedAt ??
    m.joinedAt ??
    m.createdAt
  );
}

/** Replaces a member's custom roles, keeping assignment times of roles they already had. */
export function setCustomRoleIds(db: MockDb, m: MembershipRow, roleIds: string[]) {
  const added = roleIds.filter((id) => !m.customRoleIds.includes(id));
  const removed = m.customRoleIds.filter((id) => !roleIds.includes(id));
  m.customRoleIds = [...roleIds];
  recordAssignments(db, m.organizationId, m.userId, added);
  for (const roleId of removed) forgetAssignments(db, m.organizationId, { userId: m.userId, roleId });
}

/**
 * Custom roles may grant anything, so only owners hand them out freely; everyone else may only
 * assign roles whose permissions they hold themselves (already-assigned roles may stay).
 */
export function assertCanHandOut(ctx: OrgContext, roleIds: string[], alreadyAssigned: string[] = []) {
  if (ctx.membership.role === "OWNER") return;
  // Like the permission catalog's guard: admins may also hand out custom (non-system) permissions.
  const adminForCustom = rankOf(ctx.membership.role) >= ROLE_RANK.ADMIN;
  for (const id of roleIds.filter((r) => !alreadyAssigned.includes(r))) {
    const role = ctx.db.customRoles.find((r) => r.id === id && r.organizationId === ctx.organizationId);
    const beyond = role?.permissions.filter((p) => !ctx.permissions.has(p) && !(adminForCustom && !isSystemPermission(p))) ?? [];
    if (role && beyond.length) {
      throw new MockHttpError(403, "ROLE_HIERARCHY", `You can't assign "${role.name}": it grants permissions you don't have`, { roleId: role.id, permissions: beyond });
    }
  }
}

/** 400 <MODEL>_NOT_FOUND unless every id belongs to this organization. */
export function assertBelongs(ctx: OrgContext, model: "team" | "role" | "department", ids: string[]) {
  if (ids.length === 0) return;
  const rows: { id: string; organizationId: string }[] = model === "team" ? ctx.db.teams : model === "role" ? ctx.db.customRoles : ctx.db.departments;
  const missing = ids.filter((id) => !rows.some((r) => r.id === id && r.organizationId === ctx.organizationId));
  if (missing.length) {
    const code = { team: "TEAM_NOT_FOUND", role: "ROLE_NOT_FOUND", department: "DEPARTMENT_NOT_FOUND" }[model];
    throw badRequest(`Unknown ${model} for this organization`, code, { ids: missing });
  }
}

/** Replaces the person's teams within this organization. */
export function setUserTeams(db: MockDb, organizationId: string, userId: string, teamIds: string[]) {
  const orgTeams = new Set(db.teams.filter((t) => t.organizationId === organizationId).map((t) => t.id));
  const have = db.teamMembers.filter((tm) => tm.userId === userId && orgTeams.has(tm.teamId)).map((tm) => tm.teamId);
  db.teamMembers = db.teamMembers.filter((tm) => !(tm.userId === userId && orgTeams.has(tm.teamId) && !teamIds.includes(tm.teamId)));
  const now = iso();
  for (const teamId of teamIds) if (!have.includes(teamId)) db.teamMembers.push({ teamId, userId, addedAt: now });
}
