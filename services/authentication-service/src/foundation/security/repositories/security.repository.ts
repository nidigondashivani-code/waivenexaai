import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { BlockedIp, Prisma, SecuritySettings } from '../../../generated/prisma/client.js';
import { pageArgs, type PaginationQueryDto } from '../../../common/http/pagination.js';
import { USER_SUMMARY_SELECT } from '../../shared/entities/user-summary.js';

const STALE_KEY_WHERE = (organizationId: string, now: Date, staleBefore: Date): Prisma.ApiKeyWhereInput => ({
  organizationId,
  revokedAt: null,
  AND: [
    { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    { OR: [{ lastUsedAt: { lt: staleBefore } }, { lastUsedAt: null, createdAt: { lt: staleBefore } }] },
  ],
});

/** A partial update of an organization's security policies. */
export type SecuritySettingsPatch = Prisma.SecuritySettingsUncheckedUpdateInput;
export type { BlockedIp };

type PageQuery = Pick<PaginationQueryDto, 'page' | 'pageSize'>;

/**
 * Data access for Foundation › Security: security settings, blocked IPs, members' sessions,
 * sign-in history (activity log) and the SSO sign-in lookups. Scoped by organizationId.
 */
@Injectable()
export class SecurityRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Security settings ────────────────────────────────────────────────────

  findSettings(organizationId: string) {
    return this.prisma.securitySettings.findUnique({ where: { organizationId } });
  }

  async upsertSettings(organizationId: string, patch: SecuritySettingsPatch): Promise<SecuritySettings> {
    return (await this.prisma.securitySettings.upsert({
      where: { organizationId },
      create: { ...(patch as Prisma.SecuritySettingsUncheckedCreateInput), organizationId },
      update: patch,
    })) as SecuritySettings;
  }

  /** Organization settings carry the allowed email domains for the invitation flow. */
  upsertAllowedEmailDomains(organizationId: string, allowedDomains: string[]) {
    return this.prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, allowedEmailDomains: allowedDomains },
      update: { allowedEmailDomains: allowedDomains },
    });
  }

  organizationSlug(organizationId: string) {
    return this.prisma.organization.findUnique({ where: { id: organizationId }, select: { slug: true } });
  }

  organizationIdBySlug(slug: string) {
    return this.prisma.organization.findUnique({ where: { slug }, select: { id: true } });
  }

  userMfa(userId: string) {
    return this.prisma.user.findUnique({ where: { id: userId }, select: { mfaEnabledAt: true } });
  }

  // ── Blocked IPs ──────────────────────────────────────────────────────────

  listBlockedIps(organizationId: string) {
    return this.prisma.blockedIp.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' } });
  }

  createBlockedIp(data: { organizationId: string; cidr: string; reason: string | null; expiresAt: Date | null; createdById: string | null }): Promise<BlockedIp> {
    return this.prisma.blockedIp.create({ data });
  }

  findBlockedIp(organizationId: string, id: string) {
    return this.prisma.blockedIp.findFirst({ where: { id, organizationId } });
  }

  deleteBlockedIp(id: string) {
    return this.prisma.blockedIp.delete({ where: { id } });
  }

  userSummaries(ids: string[]) {
    return this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT });
  }

  // ── Members, sessions and sign-in history ────────────────────────────────

  /** Accepted members (active or deactivated); pending invitations are not members yet. */
  async acceptedMemberIds(organizationId: string, userId?: string): Promise<string[]> {
    const rows = await this.prisma.membership.findMany({
      where: {
        organizationId,
        status: { not: 'INVITED' as const },
        ...(userId ? { userId } : {}),
      },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }

  findMembership(organizationId: string, userId: string) {
    return this.prisma.membership.findUnique({ where: { userId_organizationId: { userId, organizationId } } });
  }

  findMembershipWithUser(organizationId: string, userId: string) {
    return this.prisma.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      include: { user: { select: USER_SUMMARY_SELECT } },
    });
  }

  activeSessionsPage(userIds: string[], search: string | undefined, q: PageQuery) {
    const where = {
      userId: { in: userIds },
      revokedAt: null,
      expiresAt: { gt: new Date() },
      ...(search ? { OR: [{ ip: { contains: search } }, { userAgent: { contains: search, mode: 'insensitive' as const } }] } : {}),
    };
    return Promise.all([
      this.prisma.session.findMany({
        where,
        include: { user: { select: USER_SUMMARY_SELECT } },
        orderBy: { lastUsedAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.session.count({ where }),
    ]);
  }

  findSessionWithUser(sessionId: string) {
    return this.prisma.session.findUnique({ where: { id: sessionId }, include: { user: { select: USER_SUMMARY_SELECT } } });
  }

  loginHistoryPage(actions: string[], userIds: string[], search: string | undefined, q: PageQuery) {
    const where = {
      action: { in: actions },
      actorUserId: { in: userIds },
      ...(search ? { OR: [{ ip: { contains: search } }, { actorLabel: { contains: search, mode: 'insensitive' as const } }] } : {}),
    };
    return Promise.all([
      this.prisma.activityLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.activityLog.count({ where }),
    ]);
  }

  // ── Security score ───────────────────────────────────────────────────────

  countActiveMembers(organizationId: string) {
    return this.prisma.membership.count({ where: { organizationId, status: 'ACTIVE' } });
  }

  countActiveMembersWithMfa(organizationId: string) {
    return this.prisma.membership.count({ where: { organizationId, status: 'ACTIVE', user: { mfaEnabledAt: { not: null } } } });
  }

  countStaleApiKeys(organizationId: string, now: Date, staleBefore: Date) {
    return this.prisma.apiKey.count({ where: STALE_KEY_WHERE(organizationId, now, staleBefore) });
  }

  // ── SSO sign-in ──────────────────────────────────────────────────────────

  findUserWithActiveMemberships(email: string) {
    return this.prisma.user.findUnique({
      where: { email },
      include: { memberships: { where: { status: 'ACTIVE' }, select: { organizationId: true } } },
    });
  }

  markEmailVerified(userId: string) {
    return this.prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
  }

  createUser(data: Prisma.UserCreateInput) {
    return this.prisma.user.create({ data });
  }

  createActiveMembership(userId: string, organizationId: string) {
    return this.prisma.membership.create({
      data: { userId, organizationId, role: 'MEMBER', status: 'ACTIVE', joinedAt: new Date() },
    });
  }
}
