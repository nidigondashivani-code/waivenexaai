import { ROLE_LABELS } from '#common/services/rbac/rbac.js';
import type { MemberExtras, MemberRow } from '../models/repositories/users.repository.js';

/** A member of the organization as the Users API returns it (`id` is the user id). */
export function toMemberView(m: MemberRow, extras?: MemberExtras) {
  return {
    id: m.user.id,
    membershipId: m.id,
    email: m.user.email,
    name: m.user.name,
    firstName: m.user.firstName ?? null,
    lastName: m.user.lastName ?? null,
    avatarUrl: m.user.avatarUrl ?? null,
    phone: m.user.phone ?? null,
    jobTitle: m.jobTitle ?? null,
    role: m.role,
    roleName: ROLE_LABELS[m.role].name,
    status: m.status,
    department: m.department ? { id: m.department.id, name: m.department.name } : null,
    teams: extras?.teams.get(m.userId) ?? [],
    customRoles: extras?.customRoles.get(m.userId) ?? [],
    emailVerified: m.user.emailVerifiedAt != null,
    mfaEnabled: m.user.mfaEnabledAt != null,
    lastLoginAt: m.user.lastLoginAt ?? null,
    joinedAt: m.joinedAt ?? null,
    deactivatedAt: m.deactivatedAt ?? null,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}
export type MemberView = ReturnType<typeof toMemberView>;

/** Audit snapshot of a membership (no volatile login data). */
export const memberAudit = (v: MemberView) => ({
  id: v.membershipId,
  userId: v.id,
  email: v.email,
  name: v.name,
  firstName: v.firstName,
  lastName: v.lastName,
  phone: v.phone,
  jobTitle: v.jobTitle,
  role: v.role,
  status: v.status,
  departmentId: v.department?.id ?? null,
  teamIds: v.teams.map((t) => t.id),
  customRoleIds: v.customRoles.map((r) => r.id),
});

/** Splits "Asha Rani Kumar" → first "Asha", last "Rani Kumar". */
export function splitName(name: string): { firstName: string; lastName: string | null } {
  const parts = name.trim().split(/\s+/);
  return { firstName: parts[0] ?? name.trim(), lastName: parts.length > 1 ? parts.slice(1).join(' ') : null };
}

export const joinName = (first?: string | null, last?: string | null) => [first, last].filter(Boolean).join(' ').trim();
