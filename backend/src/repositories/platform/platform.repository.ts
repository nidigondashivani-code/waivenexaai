import { PrismaService } from '#app/prisma/prisma.service.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '#app/dto/common/pagination.js';
import { USER_SUMMARY_SELECT } from '#app/models/user-summary.js';
import { PLATFORM_ORGANIZATION_SORT, type ListPlatformOrganizationsQueryDto, type PlatformAuditQueryDto } from '#app/dto/platform/platform.dto.js';

const ORG_INCLUDE = {
  subscription: { select: { planKey: true, status: true, billingCycle: true, currentPeriodEnd: true } },
  creditWallet: { select: { allocatedCredits: true, purchasedCredits: true, usedCredits: true, expiredCredits: true } },
  _count: { select: { memberships: true } },
} satisfies Prisma.OrganizationInclude;
export type PlatformOrganizationRow = Prisma.OrganizationGetPayload<{ include: typeof ORG_INCLUDE }>;

/**
 * Cross-organization data access for platform administrators. This is the only repository that is
 * NOT scoped by organization: it must only ever be reached through `requirePlatformAdmin`.
 */
export class PlatformRepository {
  constructor(private readonly prisma: PrismaService) {}

  async platformRole(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { platformRole: true } });
    return user?.platformRole ?? null;
  }

  async isPlatformAdminEmail(email: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { email }, select: { platformRole: true } });
    return user?.platformRole === 'SUPER_ADMIN';
  }

  // ── Organizations ──
  organizationsPage(q: ListPlatformOrganizationsQueryDto): Promise<[PlatformOrganizationRow[], number]> {
    const where: Prisma.OrganizationWhereInput = {
      ...(q.search ? { OR: [{ name: ilike(q.search) }, { slug: ilike(q.search) }] } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.plan ? (q.plan === 'free' ? { OR: [{ subscription: null }, { subscription: { planKey: 'free' } }] } : { subscription: { planKey: q.plan } }) : {}),
    };
    return Promise.all([
      this.prisma.organization.findMany({ where, include: ORG_INCLUDE, orderBy: sortArgs(q, PLATFORM_ORGANIZATION_SORT, 'createdAt'), ...pageArgs(q) }),
      this.prisma.organization.count({ where }),
    ]);
  }

  organization(id: string): Promise<PlatformOrganizationRow | null> {
    return this.prisma.organization.findUnique({ where: { id }, include: ORG_INCLUDE });
  }

  owners(organizationId: string) {
    return this.prisma.membership.findMany({
      where: { organizationId, role: 'OWNER', status: 'ACTIVE' },
      select: { user: { select: USER_SUMMARY_SELECT } },
      orderBy: { createdAt: 'asc' },
    });
  }

  membersByStatus(organizationId: string) {
    return this.prisma.membership.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
  }

  setStatus(id: string, data: { status: string; suspendedAt: Date | null; suspendedReason: string | null }): Promise<PlatformOrganizationRow> {
    return this.prisma.organization.update({ where: { id }, data, include: ORG_INCLUDE });
  }

  // ── Platform analytics ──
  organizationsByStatus() {
    return this.prisma.organization.groupBy({ by: ['status'], _count: { _all: true } });
  }

  organizationsCreatedSince(from: Date) {
    return this.prisma.organization.count({ where: { createdAt: { gte: from } } });
  }

  users() {
    return this.prisma.user.count();
  }

  activeUsersSince(from: Date) {
    return this.prisma.user.count({ where: { lastLoginAt: { gte: from } } });
  }

  subscriptionsByPlan() {
    return this.prisma.subscription.groupBy({ by: ['planKey', 'status'], _count: { _all: true } });
  }

  creditUsageSince(from: Date) {
    return this.prisma.creditTransaction.groupBy({ by: ['feature'], where: { kind: 'USAGE', createdAt: { gte: from } }, _sum: { amount: true }, _count: { _all: true } });
  }

  // ── Audit (every organization) ──
  auditPage(q: PlatformAuditQueryDto) {
    const where: Prisma.AuditLogWhereInput = {
      ...(q.organizationId ? { organizationId: q.organizationId } : {}),
      ...(q.module ? { module: q.module } : {}),
      ...(q.search ? { OR: [{ entityType: ilike(q.search) }, { actorLabel: ilike(q.search) }, { module: ilike(q.search) }] } : {}),
    };
    return Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: q.order }, ...pageArgs(q) }),
      this.prisma.auditLog.count({ where }),
    ]);
  }

  organizationNames(ids: string[]) {
    return this.prisma.organization.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  }

  // ── Settings ──
  settings() {
    return this.prisma.platformSetting.findMany({ orderBy: { key: 'asc' } });
  }

  setSetting(key: string, value: Prisma.InputJsonValue, updatedById: string) {
    return this.prisma.platformSetting.upsert({ where: { key }, create: { key, value, updatedById }, update: { value, updatedById } });
  }

  removeSetting(key: string) {
    return this.prisma.platformSetting.deleteMany({ where: { key } });
  }
}
