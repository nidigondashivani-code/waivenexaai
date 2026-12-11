import { MembershipRole } from '../../generated/prisma/enums.js';

export { MembershipRole };
export type Role = (typeof MembershipRole)[keyof typeof MembershipRole];

/** Higher number = more privileged. OWNER > ADMIN > MEMBER > VIEWER. */
export const ROLE_RANK: Record<Role, number> = {
  OWNER: 40,
  ADMIN: 30,
  MEMBER: 20,
  VIEWER: 10,
};

export const PERMISSIONS = [
  'org:read',
  'org:update',
  'org:delete',
  'billing:manage',
  'member:read',
  'member:invite',
  'member:update-role',
  'member:remove',
  'workspace:read',
  'workspace:create',
  'workspace:update',
  'workspace:delete',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const VIEWER: Permission[] = ['org:read', 'member:read', 'workspace:read'];
const MEMBER: Permission[] = [...VIEWER];
const ADMIN: Permission[] = [
  ...MEMBER,
  'org:update',
  'member:invite',
  'member:update-role',
  'member:remove',
  'workspace:create',
  'workspace:update',
  'workspace:delete',
];
const OWNER: Permission[] = [...PERMISSIONS];

export const ROLE_PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  OWNER: new Set(OWNER),
  ADMIN: new Set(ADMIN),
  MEMBER: new Set(MEMBER),
  VIEWER: new Set(VIEWER),
};

/** True when `actual` is at least as privileged as `required`. */
export function roleSatisfies(actual: Role, required: Role): boolean {
  return ROLE_RANK[actual] >= ROLE_RANK[required];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].has(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return PERMISSIONS.filter((p) => ROLE_PERMISSIONS[role].has(p));
}
