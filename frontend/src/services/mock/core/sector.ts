/**
 * Which departments' resources a member works with: the rules of backend/src/utils/sector-scope.ts.
 *   - Owners (and the retired Admin role) work with everything.
 *   - Everyone else: their own department, the departments of their teams, and what they created.
 *   - No department = shared with the organization: usable by all, changed by an owner or the creator.
 */
import { forbidden } from "../http";
import type { OrgContext } from "../router";

interface Owned {
  departmentId?: string | null;
  createdById?: string | null;
}

export const seesEverySector = (ctx: OrgContext) => ctx.membership.role === "OWNER" || ctx.membership.role === "ADMIN";

/** The member's own department first, then those of their teams. */
export function sectorIds(ctx: OrgContext): string[] {
  const { db, membership, organizationId } = ctx;
  const teamIds = new Set(db.teamMembers.filter((t) => t.userId === membership.userId).map((t) => t.teamId));
  const ofTeams = db.teams.filter((t) => t.organizationId === organizationId && teamIds.has(t.id)).map((t) => t.departmentId);
  return [...new Set([membership.departmentId, ...ofTeams])].filter((id): id is string => !!id);
}

export const canManage = (ctx: OrgContext, row: Owned) =>
  seesEverySector(ctx) || (!!row.departmentId && sectorIds(ctx).includes(row.departmentId)) || (!!row.createdById && row.createdById === ctx.user.id);

export const canView = (ctx: OrgContext, row: Owned) => !row.departmentId || canManage(ctx, row);

export function assertCanManage(ctx: OrgContext, row: Owned, what: string) {
  if (!canManage(ctx, row)) throw forbidden(`This ${what} is shared with the whole organization: only its creator or an organization owner can change it.`, "SECTOR_FORBIDDEN");
}

export function assertOwnerOnly(ctx: OrgContext, action: string) {
  if (!seesEverySector(ctx)) throw forbidden(`Only an organization owner can ${action}.`, "OWNER_ONLY");
}

/** The department a resource is created in or moved to. */
export function sectorFor(ctx: OrgContext, requested: unknown): string | null {
  const id = typeof requested === "string" && requested ? requested : null;
  if (seesEverySector(ctx)) return id;
  const mine = sectorIds(ctx);
  if (!mine.length) throw forbidden("You are not assigned to a department yet. Ask the organization owner to assign you to one.", "SECTOR_REQUIRED");
  if (!id) return mine[0]!;
  if (!mine.includes(id)) throw forbidden("You can only work in your own department. An organization owner can do this for other departments.", "SECTOR_FORBIDDEN");
  return id;
}

/** The fields every sector resource carries in API responses. */
export function accessView(ctx: OrgContext, row: Owned & { enabled?: boolean }) {
  const dep = row.departmentId ? ctx.db.departments.find((d) => d.id === row.departmentId && d.organizationId === ctx.organizationId) : undefined;
  return { departmentId: dep?.id ?? null, department: dep ? { id: dep.id, name: dep.name } : null, enabled: row.enabled !== false, canEdit: canManage(ctx, row) };
}
