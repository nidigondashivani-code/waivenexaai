import { ConflictException, ForbiddenException } from '#app/utils/http-exceptions.js';
import { ROLE_LABELS, ROLE_RANK, SYSTEM_ROLES, type Role } from '#app/constants/rbac.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';

/** Who is acting: the caller's user id (null for organization API keys) and base-role rank. */
export interface Actor {
  userId: string | null;
  role: Role;
  rank: number;
  /** Effective permissions of the caller (custom roles may only be handed out within them). */
  permissions: ReadonlySet<string>;
}

/**
 * Organization API keys have no seat; they act with Organization Admin rank at most, so a key can
 * never promote someone to Owner or touch an Owner.
 */
export function actorFrom(m: ResolvedMembership): Actor {
  const role: Role = m.principal === 'api_key' && !m.userId ? 'ADMIN' : m.role;
  return { userId: m.userId, role, rank: ROLE_RANK[role], permissions: m.permissions };
}

export const roleName = (role: Role) => ROLE_LABELS[role].name;

/** You may only manage people at or below your own rank. */
export function assertCanManage(actor: Actor, targetRole: Role): void {
  if (ROLE_RANK[targetRole] > actor.rank) {
    throw new ForbiddenException({
      message: `Only someone with the ${roleName(targetRole)} role or higher can manage this person`,
      code: 'ROLE_HIERARCHY',
    });
  }
}

/** You can't grant a role above your own. */
export function assertCanGrant(actor: Actor, role: Role): void {
  if (actor.role !== 'OWNER' || !SYSTEM_ROLES.includes(role) || ROLE_RANK[role] > actor.rank) {
    throw new ForbiddenException({
      message: `You can't grant the ${roleName(role)} role: it is above your own`,
      code: 'ROLE_HIERARCHY',
    });
  }
}

export function assertNotSelf(actor: Actor, userId: string, action: string): void {
  if (actor.userId === userId) {
    throw new ForbiddenException({ message: `You can't ${action} yourself`, code: 'CANNOT_MODIFY_SELF' });
  }
}

export function lastOwner(action: string) {
  return new ConflictException({
    message: `This is the organization's only owner. Make someone else an owner before you ${action}.`,
    code: 'LAST_OWNER',
  });
}
