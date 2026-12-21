import { PrismaService } from '#app/prisma/prisma.service.js';
import type { MembershipRole, Prisma } from '#app/prisma/generated/prisma/client.js';
import { ilike, pageArgs } from '#app/dto/common/pagination.js';
import { USER_SUMMARY_SELECT } from '#app/models/user-summary.js';
import type { ListUsersQueryDto } from '#app/dto/users/users.dto.js';

export const MEMBER_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  firstName: true,
  lastName: true,
  phone: true,
  lastLoginAt: true,
  emailVerifiedAt: true,
  mfaEnabledAt: true,
  createdAt: true,
} as const;

export const MEMBER_INCLUDE = {
  user: { select: MEMBER_USER_SELECT },
  department: { select: { id: true, name: true } },
} satisfies Prisma.MembershipInclude;

export type MemberRow = Prisma.MembershipGetPayload<{ include: typeof MEMBER_INCLUDE }>;

export interface MemberExtras {
  teams: Map<string, { id: string; name: string }[]>;
  customRoles: Map<string, { id: string; key: string; name: string; color: string }[]>;
}

/**
 * Data access for organization members (Membership joined to User). Every query is scoped by
 * organizationId: a membership row is the tenant boundary for a person.
 */
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  where(organizationId: string, q: Partial<ListUsersQueryDto>): Prisma.MembershipWhereInput {
    const userWhere: Prisma.UserWhereInput[] = [];
    if (q.search) {
      userWhere.push({
        OR: [{ name: ilike(q.search) }, { email: ilike(q.search) }, { firstName: ilike(q.search) }, { lastName: ilike(q.search) }],
      });
    }
    if (q.teamId) userWhere.push({ teamMemberships: { some: { teamId: q.teamId } } });
    if (q.customRoleId) userWhere.push({ userRoles: { some: { roleId: q.customRoleId, organizationId } } });
    return {
      organizationId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.role ? { role: q.role } : {}),
      ...(q.departmentId ? { departmentId: q.departmentId } : {}),
      ...(userWhere.length ? { user: userWhere.length === 1 ? userWhere[0] : { AND: userWhere } } : {}),
    };
  }

  orderBy(q: Pick<ListUsersQueryDto, 'sort' | 'order'>): Prisma.MembershipOrderByWithRelationInput {
    const field = q.sort ?? 'name';
    const order = q.sort ? q.order : 'asc';
    if (field === 'name' || field === 'email' || field === 'lastLoginAt') return { user: { [field]: order } };
    return { [field]: order };
  }

  async findPage(organizationId: string, q: ListUsersQueryDto): Promise<[MemberRow[], number]> {
    const where = this.where(organizationId, q);
    return Promise.all([
      this.prisma.membership.findMany({ where, include: MEMBER_INCLUDE, orderBy: this.orderBy(q), ...pageArgs(q) }),
      this.prisma.membership.count({ where }),
    ]);
  }

  findAll(organizationId: string, q: Partial<ListUsersQueryDto>, take = 10_000): Promise<MemberRow[]> {
    return this.prisma.membership.findMany({
      where: this.where(organizationId, q),
      include: MEMBER_INCLUDE,
      orderBy: this.orderBy({ sort: q.sort, order: q.order ?? 'asc' }),
      take,
    });
  }

  findByUser(organizationId: string, userId: string): Promise<MemberRow | null> {
    return this.prisma.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      include: MEMBER_INCLUDE,
    });
  }

  /** Teams and custom roles of many members in two queries. */
  async extras(organizationId: string, userIds: string[]): Promise<MemberExtras> {
    const teams = new Map<string, { id: string; name: string }[]>();
    const customRoles = new Map<string, { id: string; key: string; name: string; color: string }[]>();
    if (userIds.length === 0) return { teams, customRoles };
    const [teamRows, roleRows] = await Promise.all([
      this.prisma.teamMember.findMany({
        where: { userId: { in: userIds }, team: { organizationId } },
        include: { team: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.userRole.findMany({
        where: { organizationId, userId: { in: userIds } },
        include: { role: { select: { id: true, key: true, name: true, color: true } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);
    for (const t of teamRows) teams.set(t.userId, [...(teams.get(t.userId) ?? []), { id: t.team.id, name: t.team.name }]);
    for (const r of roleRows) {
      customRoles.set(r.userId, [...(customRoles.get(r.userId) ?? []), { id: r.role.id, key: r.role.key, name: r.role.name, color: r.role.color }]);
    }
    return { teams, customRoles };
  }

  // ── Member detail ─────────────────────────────────────────────────────────

  permissionOverrides(organizationId: string, userId: string) {
    return this.prisma.userPermission.findMany({ where: { organizationId, userId }, orderBy: { permission: 'asc' } });
  }

  workspaceMemberships(organizationId: string, userId: string) {
    return this.prisma.workspaceMember.findMany({
      where: { userId, workspace: { organizationId } },
      include: { workspace: { select: { id: true, name: true, slug: true, status: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** The newest open invitation of a seat. */
  pendingInvitation(membershipId: string) {
    return this.prisma.invitation.findFirst({
      where: { membershipId, acceptedAt: null, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  userContact(userId: string) {
    return this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } });
  }

  /** Active members matching a name / email search or an id list (people pickers). */
  lookupActive(organizationId: string, q: { search?: string; ids: string[] }, take: number) {
    return this.prisma.membership.findMany({
      where: {
        organizationId,
        status: 'ACTIVE',
        ...(q.ids.length ? { userId: { in: q.ids } } : {}),
        ...(q.search ? { user: { OR: [{ name: ilike(q.search) }, { email: ilike(q.search) }] } } : {}),
      },
      include: { user: { select: USER_SUMMARY_SELECT } },
      orderBy: { createdAt: 'asc' },
      take,
    });
  }

  rolesByIds(organizationId: string, ids: string[]) {
    return this.prisma.role.findMany({ where: { organizationId, id: { in: ids } } });
  }

  // ── Member writes ─────────────────────────────────────────────────────────

  /** Updates the account profile and the membership in one transaction. */
  async updateProfile(
    userId: string,
    membershipId: string,
    user: Prisma.UserUpdateInput,
    membership: Prisma.MembershipUncheckedUpdateInput,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: user }),
      this.prisma.membership.update({ where: { id: membershipId }, data: membership }),
    ]);
  }

  updateMembership(membershipId: string, data: Prisma.MembershipUncheckedUpdateInput) {
    return this.prisma.membership.update({ where: { id: membershipId }, data });
  }

  /** Pending invitations carry the role too. */
  setPendingInvitationsRole(membershipId: string, role: MembershipRole) {
    return this.prisma.invitation.updateMany({
      where: { membershipId, acceptedAt: null, revokedAt: null },
      data: { role },
    });
  }

  /** Clears the person as department head / team manager, in one transaction. */
  async releaseLeadership(organizationId: string, userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.department.updateMany({ where: { organizationId, headUserId: userId }, data: { headUserId: null } }),
      this.prisma.team.updateMany({ where: { organizationId, managerUserId: userId }, data: { managerUserId: null } }),
    ]);
  }

  countActiveOwners(organizationId: string): Promise<number> {
    return this.prisma.membership.count({ where: { organizationId, role: 'OWNER', status: 'ACTIVE' } });
  }

  /** Validates that every id belongs to this organization; returns the ones that don't. */
  async teamDepartments(organizationId: string, teamIds: string[]): Promise<(string | null)[]> {
    const rows = await this.prisma.team.findMany({ where: { organizationId, id: { in: teamIds } }, select: { departmentId: true } });
    return rows.map((r) => r.departmentId);
  }

  async missingIds(model: 'team' | 'role' | 'department', organizationId: string, ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const args = { where: { organizationId, id: { in: ids } }, select: { id: true } };
    const found: { id: string }[] =
      model === 'team'
        ? await this.prisma.team.findMany(args)
        : model === 'role'
          ? await this.prisma.role.findMany(args)
          : await this.prisma.department.findMany(args);
    const ok = new Set(found.map((r) => r.id));
    return ids.filter((id) => !ok.has(id));
  }

  /** Replaces the person's team memberships within this organization. */
  async setTeams(organizationId: string, userId: string, teamIds: string[], actorId: string | null): Promise<void> {
    const current = await this.prisma.teamMember.findMany({ where: { userId, team: { organizationId } }, select: { teamId: true } });
    const have = new Set(current.map((t) => t.teamId));
    const remove = [...have].filter((id) => !teamIds.includes(id));
    const add = teamIds.filter((id) => !have.has(id));
    await this.prisma.$transaction([
      this.prisma.teamMember.deleteMany({ where: { userId, teamId: { in: remove } } }),
      this.prisma.teamMember.createMany({ data: add.map((teamId) => ({ teamId, userId, addedById: actorId })) }),
    ]);
  }

  /** Replaces the person's custom role assignments within this organization. */
  async setCustomRoles(organizationId: string, userId: string, roleIds: string[], actorId: string | null): Promise<void> {
    const current = await this.prisma.userRole.findMany({ where: { organizationId, userId }, select: { roleId: true } });
    const have = new Set(current.map((r) => r.roleId));
    const remove = [...have].filter((id) => !roleIds.includes(id));
    const add = roleIds.filter((id) => !have.has(id));
    await this.prisma.$transaction([
      this.prisma.userRole.deleteMany({ where: { organizationId, userId, roleId: { in: remove } } }),
      this.prisma.userRole.createMany({ data: add.map((roleId) => ({ organizationId, userId, roleId, assignedById: actorId })) }),
    ]);
  }

  /** Removes the person's organization-scoped records (teams, custom roles, overrides, workspaces) and the membership. */
  async removeMember(organizationId: string, membershipId: string, userId: string): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.teamMember.deleteMany({ where: { userId, team: { organizationId } } }),
      this.prisma.userRole.deleteMany({ where: { organizationId, userId } }),
      this.prisma.userPermission.deleteMany({ where: { organizationId, userId } }),
      this.prisma.workspaceMember.deleteMany({ where: { userId, workspace: { organizationId } } }),
      this.prisma.membership.delete({ where: { id: membershipId } }),
    ]);
  }

  /**
   * Accounts created only to hold an invitation (never signed in, no password, no OAuth) are deleted
   * once their last membership is gone, so the email can register normally.
   */
  async deletePlaceholderUser(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { memberships: { select: { id: true } }, oauthAccounts: { select: { id: true } } },
    });
    if (!user || !isPlaceholder(user) || user.memberships.length > 0 || user.oauthAccounts.length > 0) return;
    await this.prisma.user.delete({ where: { id: userId } });
  }
}

/** An account that exists only because someone was invited (cannot sign in yet). */
export function isPlaceholder(u: { passwordHash: string | null; emailVerifiedAt: Date | null; lastLoginAt: Date | null }): boolean {
  return u.passwordHash === null && u.emailVerifiedAt === null && u.lastLoginAt === null;
}
