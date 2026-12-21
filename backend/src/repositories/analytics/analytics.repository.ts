import { PrismaService } from '#app/prisma/prisma.service.js';
import { USER_SUMMARY_SELECT } from '#app/models/user-summary.js';

/** Read-only counts for the analytics endpoints. Every query is scoped by organizationId. */
export class AnalyticsRepository {
  constructor(private readonly prisma: PrismaService) {}

  membersByStatus(organizationId: string) {
    return this.prisma.membership.groupBy({ by: ['status'], where: { organizationId }, _count: { _all: true } });
  }

  /** Everyone who works in the organization, for the productivity table. */
  activeMembers(organizationId: string) {
    return this.prisma.membership.findMany({
      where: { organizationId, status: 'ACTIVE' },
      select: { role: true, jobTitle: true, departmentId: true, user: { select: { ...USER_SUMMARY_SELECT, lastLoginAt: true } } },
      orderBy: { createdAt: 'asc' },
      take: 500,
    });
  }

  leadsByStatus(organizationId: string, userId?: string) {
    return this.prisma.lead.groupBy({ by: ['status'], where: { organizationId, ...(userId ? { assignedEmployeeId: userId } : {}) }, _count: { _all: true } });
  }

  leadsByAssigneeAndStatus(organizationId: string) {
    return this.prisma.lead.groupBy({ by: ['assignedEmployeeId', 'status'], where: { organizationId, assignedEmployeeId: { not: null } }, _count: { _all: true } });
  }

  leadsClosedSince(organizationId: string, from: Date, userId?: string) {
    return this.prisma.lead.count({ where: { organizationId, closedAt: { gte: from }, ...(userId ? { assignedEmployeeId: userId } : {}) } });
  }

  tasksByStatus(organizationId: string, userId?: string) {
    return this.prisma.task.groupBy({ by: ['status'], where: { organizationId, ...(userId ? { assignedEmployeeId: userId } : {}) }, _count: { _all: true } });
  }

  tasksByAssigneeAndStatus(organizationId: string) {
    return this.prisma.task.groupBy({ by: ['assignedEmployeeId', 'status'], where: { organizationId, assignedEmployeeId: { not: null } }, _count: { _all: true } });
  }

  overdueTasks(organizationId: string, userId?: string) {
    return this.prisma.task.count({
      where: { organizationId, status: { not: 'DONE' }, dueAt: { lt: new Date() }, ...(userId ? { assignedEmployeeId: userId } : {}) },
    });
  }

  /** Seconds of generated speech since `from`. */
  async voiceSeconds(organizationId: string, from: Date, userId?: string): Promise<number> {
    const { _sum } = await this.prisma.voiceGeneration.aggregate({
      where: { organizationId, status: 'SUCCEEDED', createdAt: { gte: from }, ...(userId ? { userId } : {}) },
      _sum: { durationSec: true },
    });
    return Number(_sum.durationSec ?? 0);
  }

  async voiceSecondsByUser(organizationId: string, from: Date): Promise<Map<string, number>> {
    const rows = await this.prisma.voiceGeneration.groupBy({
      by: ['userId'],
      where: { organizationId, status: 'SUCCEEDED', createdAt: { gte: from }, userId: { not: null } },
      _sum: { durationSec: true },
    });
    return new Map(rows.map((r) => [r.userId!, Number(r._sum.durationSec ?? 0)]));
  }

  subscription(organizationId: string) {
    return this.prisma.subscription.findUnique({ where: { organizationId } });
  }
}
