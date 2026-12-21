/**
 * Turns core rows into the shapes the API returns, and computes effective permissions exactly
 * like the real PermissionResolver: base role ∪ custom roles ∪ allow − deny (owners never lose any).
 */
import type { SystemRole, UserSummary } from "@/shared/models/types";
import type { Member } from "@/features/organization/users/models/types";
import type { Membership, PublicUser } from "@/services/api/types";
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLE_INFO } from "./rbac";
import { singleton, type AccountRow, type MembershipRow, type MockDb } from "./tables";

/** The organization's base-role permission matrix (editable on the Permissions page). */
export function rolePermissions(db: MockDb, organizationId: string): Record<SystemRole, string[]> {
  return singleton(db, "rolePermissions", organizationId, () => structuredClone(DEFAULT_ROLE_PERMISSIONS));
}

export function effectivePermissions(db: MockDb, m: MembershipRow): string[] {
  const set = new Set(rolePermissions(db, m.organizationId)[m.role] ?? []);
  if (m.role === "OWNER") PERMISSIONS.forEach((p) => set.add(p));
  for (const roleId of m.customRoleIds) db.customRoles.find((r) => r.id === roleId)?.permissions.forEach((p) => set.add(p));
  m.allow.forEach((p) => set.add(p));
  if (m.role !== "OWNER") {
    m.deny.forEach((p) => set.delete(p));
    set.delete("member:invite");
    set.delete("member:import");
  }
  return [...set].sort();
}

export const account = (db: MockDb, userId: string | null | undefined) => (userId ? db.accounts.find((a) => a.id === userId) : undefined);

export function userSummary(db: MockDb, userId: string | null | undefined): UserSummary | null {
  const a = account(db, userId);
  return a ? { id: a.id, name: a.name, email: a.email, avatarUrl: a.avatarUrl } : null;
}

export function membershipOf(db: MockDb, organizationId: string, userId: string) {
  return db.memberships.find((m) => m.organizationId === organizationId && m.userId === userId);
}

export function publicUser(a: AccountRow): PublicUser & { appRole: AccountRow["appRole"] } {
  return {
    id: a.id,
    email: a.email,
    name: a.name,
    avatarUrl: a.avatarUrl,
    emailVerified: a.emailVerified,
    hasPassword: !!a.password,
    firstName: a.firstName,
    lastName: a.lastName,
    phone: a.phone,
    mfaEnabled: a.mfaEnabled,
    lastLoginAt: a.lastLoginAt,
    createdAt: a.createdAt,
    appRole: a.appRole,
  };
}

/** `/auth/me` memberships: active ones only, with the effective permission list. */
export function myMemberships(db: MockDb, userId: string): Membership[] {
  return db.memberships
    .filter((m) => m.userId === userId && m.status === "ACTIVE")
    .flatMap((m) => {
      const org = db.organizations.find((o) => o.id === m.organizationId);
      if (!org) return [];
      return [{ id: m.id, role: m.role, permissions: effectivePermissions(db, m), organization: { id: org.id, name: org.name, slug: org.slug }, createdAt: m.createdAt }];
    });
}

/** A member row of the Users module. */
export function memberView(db: MockDb, m: MembershipRow): Member {
  const a = account(db, m.userId)!;
  const dept = m.departmentId ? db.departments.find((d) => d.id === m.departmentId) : undefined;
  const teamIds = new Set(db.teamMembers.filter((t) => t.userId === m.userId).map((t) => t.teamId));
  return {
    id: a.id,
    membershipId: m.id,
    email: a.email,
    name: a.name,
    firstName: a.firstName,
    lastName: a.lastName,
    avatarUrl: a.avatarUrl,
    phone: a.phone,
    jobTitle: m.jobTitle,
    role: m.role,
    roleName: ROLE_INFO[m.role].name,
    status: m.status,
    department: dept ? { id: dept.id, name: dept.name } : null,
    teams: db.teams.filter((t) => t.organizationId === m.organizationId && teamIds.has(t.id)).map((t) => ({ id: t.id, name: t.name })),
    customRoles: m.customRoleIds.flatMap((id) => {
      const r = db.customRoles.find((x) => x.id === id);
      return r ? [{ id: r.id, name: r.name, key: r.key, color: r.color }] : [];
    }),
    emailVerified: a.emailVerified,
    mfaEnabled: a.mfaEnabled,
    lastLoginAt: a.lastLoginAt,
    joinedAt: m.joinedAt,
    deactivatedAt: m.deactivatedAt,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

export const orgMemberships = (db: MockDb, organizationId: string) => db.memberships.filter((m) => m.organizationId === organizationId);
