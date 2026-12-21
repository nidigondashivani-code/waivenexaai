import { PrismaService } from '#app/prisma/prisma.service.js';
import type { Invitation, Membership, MembershipRole, Prisma, User } from '#app/prisma/generated/prisma/client.js';

export type { Membership, User };

/** An invitation with the organization summary and the invited seat (membership + account). */
export type InvitationWithOrg = Invitation & {
  organization: { id: string; name: string; slug: string };
  membership: Membership & { user: User; department: { name: string } | null };
};

/**
 * Data access for invitations and the accounts / memberships they create. Invitation tokens are
 * looked up by their SHA-256 only.
 */
export class InvitationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Accounts ──────────────────────────────────────────────────────────────

  findUserByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  findUserById(id: string) {
    return this.prisma.user.findUnique({ where: { id } });
  }

  userName(id: string) {
    return this.prisma.user.findUnique({ where: { id }, select: { name: true } });
  }

  createUser(data: Prisma.UserCreateInput) {
    return this.prisma.user.create({ data });
  }

  updateUser(id: string, data: Prisma.UserUpdateInput) {
    return this.prisma.user.update({ where: { id }, data });
  }

  oauthAccountCount(userId: string) {
    return this.prisma.oAuthAccount.count({ where: { userId } });
  }

  // ── Organization ──────────────────────────────────────────────────────────

  organizationSummary(organizationId: string) {
    return this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, slug: true } });
  }

  branding(organizationId: string) {
    return this.prisma.organizationBranding.findUnique({ where: { organizationId } });
  }

  allowedEmailDomains(organizationId: string) {
    return this.prisma.organizationSettings.findUnique({ where: { organizationId }, select: { allowedEmailDomains: true } });
  }

  departmentNames(organizationId: string) {
    return this.prisma.department.findMany({ where: { organizationId }, select: { id: true, name: true } });
  }

  // ── Memberships ───────────────────────────────────────────────────────────

  findMembership(organizationId: string, userId: string) {
    return this.prisma.membership.findUnique({ where: { userId_organizationId: { userId, organizationId } } });
  }

  createMembership(data: Prisma.MembershipUncheckedCreateInput): Promise<Membership> {
    return this.prisma.membership.create({ data });
  }

  activateMembership(membershipId: string, joinedAt: Date) {
    return this.prisma.membership.update({ where: { id: membershipId }, data: { status: 'ACTIVE', joinedAt } });
  }

  // ── Invitations ───────────────────────────────────────────────────────────

  findByTokenHash(tokenHash: string): Promise<InvitationWithOrg | null> {
    return this.prisma.invitation.findUnique({
      where: { tokenHash },
      include: { organization: { select: { id: true, name: true, slug: true } }, membership: { include: { user: true, department: { select: { name: true } } } } },
    }) as Promise<InvitationWithOrg | null>;
  }

  create(data: {
    organizationId: string;
    membershipId: string;
    email: string;
    role: MembershipRole;
    tokenHash: string;
    invitedById: string | null;
    expiresAt: Date;
  }) {
    return this.prisma.invitation.create({ data });
  }

  /** Revokes every open invitation of the seat. */
  revokePending(membershipId: string, revokedAt: Date) {
    return this.prisma.invitation.updateMany({ where: { membershipId, acceptedAt: null, revokedAt: null }, data: { revokedAt } });
  }

  /** Marks the invitation accepted if it is still open; returns how many rows were claimed (0 or 1). */
  async claim(id: string, acceptedAt: Date): Promise<number> {
    const claimed = await this.prisma.invitation.updateMany({
      where: { id, acceptedAt: null, revokedAt: null },
      data: { acceptedAt },
    });
    return claimed.count;
  }
}
