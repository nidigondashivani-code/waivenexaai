import { PrismaService } from '#app/prisma/prisma.service.js';

/** Rows per status value. */
export interface StatusCount {
  status: string;
  count: number;
}

const counts = (groups: { status: string; _count: { _all: number } }[]): StatusCount[] =>
  groups.map((g) => ({ status: g.status, count: g._count._all }));

/** Read-only aggregates behind the dashboard overview, all scoped by organization. */
export class DashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  organization(organizationId: string) {
    return this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, slug: true, createdAt: true } });
  }

  branding(organizationId: string) {
    return this.prisma.organizationBranding.findUnique({ where: { organizationId }, select: { logoUrl: true } });
  }

  subscription(organizationId: string) {
    return this.prisma.subscription.findUnique({ where: { organizationId } });
  }

  countDepartments(organizationId: string): Promise<number> {
    return this.prisma.department.count({ where: { organizationId } });
  }

  countTeams(organizationId: string): Promise<number> {
    return this.prisma.team.count({ where: { organizationId } });
  }

  countRoles(organizationId: string): Promise<number> {
    return this.prisma.role.count({ where: { organizationId } });
  }

  recentAgentSessions(organizationId: string, take = 8) {
    return this.prisma.voiceSession.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        agentId: true,
        channel: true,
        status: true,
        customerName: true,
        customerPhone: true,
        summary: true,
        startedAt: true,
        endedAt: true,
        createdAt: true,
        agent: { select: { name: true } },
      },
    });
  }

  recentAgentCalls(organizationId: string, take = 8) {
    return this.prisma.voiceCall.findMany({
      where: { organizationId },
      orderBy: { createdAt: 'desc' },
      take,
      select: {
        id: true,
        agentId: true,
        direction: true,
        status: true,
        customerName: true,
        customerPhone: true,
        startedAt: true,
        createdAt: true,
        agent: { select: { name: true } },
      },
    });
  }

  async workspaceStatusCounts(organizationId: string): Promise<StatusCount[]> {
    const groups = await this.prisma.workspace.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
    return counts(groups);
  }

  async membershipStatusCounts(organizationId: string): Promise<StatusCount[]> {
    const groups = await this.prisma.membership.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
    return counts(groups);
  }

  async webhookStatusCounts(organizationId: string): Promise<StatusCount[]> {
    const groups = await this.prisma.webhook.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
    return counts(groups);
  }

  async webhookDeliveryStatusCounts(organizationId: string, since: Date): Promise<StatusCount[]> {
    const groups = await this.prisma.webhookDelivery.groupBy({
      by: ['status'],
      where: { organizationId, createdAt: { gte: since } },
      _count: { _all: true },
    });
    return counts(groups);
  }

  async integrationStatusCounts(organizationId: string): Promise<StatusCount[]> {
    const groups = await this.prisma.integration.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
    return counts(groups);
  }

  /** Live (not deleted) files: total bytes and count. */
  async storageTotals(organizationId: string): Promise<{ usedBytes: number; fileCount: number }> {
    const agg = await this.prisma.storedFile.aggregate({ where: { organizationId, deletedAt: null }, _sum: { size: true }, _count: { id: true } });
    return { usedBytes: agg._sum.size ?? 0, fileCount: agg._count.id };
  }

  /** API keys that are neither revoked nor expired at `now`. */
  countActiveApiKeys(organizationId: string, now: Date): Promise<number> {
    return this.prisma.apiKey.count({
      where: { organizationId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    });
  }

  /** Request / error totals per day across the organization's API keys since `start`. */
  async dailyApiUsage(organizationId: string, start: Date): Promise<{ date: Date; count: number; errors: number }[]> {
    const rows = await this.prisma.apiKeyUsage.groupBy({
      by: ['date'],
      where: { apiKey: { is: { organizationId } }, date: { gte: start } },
      _sum: { count: true, errors: true },
    });
    return rows.map((row) => ({ date: row.date, count: row._sum.count ?? 0, errors: row._sum.errors ?? 0 }));
  }

  securitySettings(organizationId: string) {
    return this.prisma.securitySettings.findUnique({ where: { organizationId } });
  }

  countBlockedIps(organizationId: string): Promise<number> {
    return this.prisma.blockedIp.count({ where: { organizationId } });
  }

  countActiveMembers(organizationId: string): Promise<number> {
    return this.prisma.membership.count({ where: { organizationId, status: 'ACTIVE' } });
  }

  countActiveMembersWithMfa(organizationId: string): Promise<number> {
    return this.prisma.membership.count({ where: { organizationId, status: 'ACTIVE', user: { mfaEnabledAt: { not: null } } } });
  }
}
