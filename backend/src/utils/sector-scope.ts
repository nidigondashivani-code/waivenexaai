import { ForbiddenException } from '#app/utils/http-exceptions.js';
import { RequestContext } from '#app/utils/request-context.js';
import type { Role } from '#app/constants/rbac.js';

/**
 * Sector scope: *which* agents, voices, knowledge and calls a person may work with. Permissions
 * (constants/rbac.ts) decide what kind of action is allowed; the scope decides on whose data.
 *
 *   - Organization owners (and organization API keys) work with everything.
 *   - Everyone else works in their sectors: their own department plus the departments of their
 *     teams, and whatever they created themselves.
 *   - Resources without a department are shared: everyone can use them, only an owner or the
 *     creator can change them.
 *
 * Anything outside the scope is reported as not found, so its existence does not leak.
 */
export interface SectorScope {
  /** Owner-level access to the whole organization. */
  all: boolean;
  userId: string | null;
  departmentIds: readonly string[];
}

const EVERYTHING: SectorScope = { all: true, userId: null, departmentIds: [] };
const NOTHING: SectorScope = { all: false, userId: null, departmentIds: [] };

/** Roles that see every sector. ADMIN is retired but existing administrators keep organization-wide access. */
export const seesEverySector = (role: Role): boolean => role === 'OWNER' || role === 'ADMIN';

/**
 * The scope of the current request, set when the membership is resolved. Background work runs outside
 * a request and is not limited; a request without a resolved membership gets nothing.
 */
export function currentSector(): SectorScope {
  const ctx = RequestContext.get();
  return ctx ? (ctx.sector ?? NOTHING) : EVERYTHING;
}

interface Owned {
  departmentId: string | null;
  createdById: string | null;
}

/** Rows the caller may change: their sectors' and their own. */
export function manageableWhere(scope = currentSector()) {
  if (scope.all) return {};
  return {
    OR: [
      { departmentId: { in: [...scope.departmentIds] } },
      ...(scope.userId ? [{ createdById: scope.userId }] : []),
    ],
  };
}

/** Rows the caller may see and use: everything they manage, plus what is shared with the organization. */
export function visibleWhere(scope = currentSector()) {
  if (scope.all) return {};
  return { OR: [{ departmentId: null }, ...manageableWhere(scope).OR!] };
}

/** Records of an agent's work (calls, conversations, recordings): customer data, so never "shared". */
export function ofManagedAgent(scope = currentSector()) {
  return scope.all ? {} : { agent: { is: manageableWhere(scope) } };
}

export function canManage(row: Owned, scope = currentSector()): boolean {
  return scope.all || (!!row.departmentId && scope.departmentIds.includes(row.departmentId)) || (!!scope.userId && row.createdById === scope.userId);
}

/** Refuses a change to something the caller can see but does not own (a resource shared with the organization). */
export function assertCanManage(row: Owned, what: string, scope = currentSector()): void {
  if (canManage(row, scope)) return;
  throw new ForbiddenException({ message: `This ${what} is shared with the whole organization: only its creator or an organization owner can change it.`, code: 'SECTOR_FORBIDDEN' });
}

/** Only an organization owner (or an organization API key) may do this. */
export function assertEverySector(action: string, scope = currentSector()): void {
  if (scope.all) return;
  throw new ForbiddenException({ message: `Only an organization owner can ${action}.`, code: 'OWNER_ONLY' });
}

/**
 * The department a resource is created in (or moved to). Owners choose freely; everyone else stays in
 * their sectors and defaults to the first one, their own department.
 */
export function sectorFor(requested: string | null | undefined, scope = currentSector()): string | null {
  if (scope.all) return requested ?? null;
  if (!scope.departmentIds.length) {
    throw new ForbiddenException({ message: 'You are not assigned to a department yet. Ask the organization owner to assign you to one.', code: 'SECTOR_REQUIRED' });
  }
  if (!requested) return scope.departmentIds[0]!;
  assertInSector(requested, scope);
  return requested;
}

/** The caller may place people, teams or resources only in their own sectors. */
export function assertInSector(departmentId: string | null | undefined, scope = currentSector()): void {
  if (scope.all || (departmentId && scope.departmentIds.includes(departmentId))) return;
  throw new ForbiddenException({ message: 'You can only work in your own department. An organization owner can do this for other departments.', code: 'SECTOR_FORBIDDEN' });
}

/** Cache key part: results computed for one scope must never be served to another. */
export function sectorKey(scope = currentSector()): string {
  return scope.all ? 'all' : `${scope.userId ?? '-'}:${[...scope.departmentIds].sort().join(',')}`;
}
