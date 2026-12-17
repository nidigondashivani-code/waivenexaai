import { Injectable } from '@nestjs/common';
import type { Prisma } from '#prisma/generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '#common/controllers/http/pagination.js';
import { PrismaService } from '#prisma/prisma.service.js';
import { ACTIVITY_SORT, type ActivityFilterDto } from '../dto/activity.dto.js';
import { EXPORT_LIMIT, dateRange } from '#modules/foundation/activity/services/utils/log-filters.js';

export type ActivityRow = Prisma.ActivityLogGetPayload<object>;
export type ActivityLogCreateData = Prisma.ActivityLogUncheckedCreateInput;

/**
 * Data access for the activity timeline. An organization's timeline is its own entries plus the
 * account-level entries (sign-ins, sign-outs, password / 2FA changes) of its current members.
 */
@Injectable()
export class ActivityRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: ActivityLogCreateData): Promise<void> {
    await this.prisma.activityLog.create({ data });
  }

  async findPage(organizationId: string, q: ActivityFilterDto): Promise<[ActivityRow[], number]> {
    const where = await this.where(organizationId, q);
    return Promise.all([
      this.prisma.activityLog.findMany({ where, orderBy: [sortArgs(q, ACTIVITY_SORT, 'createdAt'), { id: 'desc' }], ...pageArgs(q) }),
      this.prisma.activityLog.count({ where }),
    ]);
  }

  /**
   * The newest `take` rows of each part of the organization's scope. One query per part: each reads the
   * newest rows straight from the (organizationId, createdAt) index, where a single OR query would sort
   * the organization's whole history. The caller merges the parts.
   */
  async newestPerScopePart(organizationId: string, take: number): Promise<ActivityRow[][]> {
    const { OR: parts } = await this.scope(organizationId);
    return Promise.all(
      parts.map((where) => this.prisma.activityLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take })),
    );
  }

  async findInScope(organizationId: string, id: string): Promise<ActivityRow | null> {
    const scope = await this.scope(organizationId);
    return this.prisma.activityLog.findFirst({ where: { AND: [scope, { id }] } });
  }

  /** Rows for CSV export (same filters as the list, capped). */
  async findForExport(organizationId: string, q: ActivityFilterDto): Promise<ActivityRow[]> {
    const where = await this.where(organizationId, q);
    return this.prisma.activityLog.findMany({ where, orderBy: [sortArgs(q, ACTIVITY_SORT, 'createdAt'), { id: 'desc' }], take: EXPORT_LIMIT });
  }

  private async scope(organizationId: string): Promise<{ OR: Prisma.ActivityLogWhereInput[] }> {
    const members = await this.prisma.membership.findMany({
      where: { organizationId, status: { not: 'INVITED' } },
      select: { userId: true },
    });
    const userIds = members.map((m) => m.userId);
    return {
      OR: [
        { organizationId },
        ...(userIds.length ? [{ organizationId: null, actorUserId: { in: userIds } }] : []),
      ],
    };
  }

  private async where(organizationId: string, q: ActivityFilterDto): Promise<Prisma.ActivityLogWhereInput> {
    const and: Prisma.ActivityLogWhereInput[] = [await this.scope(organizationId)];
    if (q.category) and.push({ category: q.category });
    if (q.actorUserId) and.push({ actorUserId: q.actorUserId });
    if (q.action) and.push(q.action.endsWith('.') ? { action: { startsWith: q.action } } : { action: q.action });
    if (q.targetId) and.push({ targetId: q.targetId });
    const range = dateRange(q.from, q.to);
    if (range) and.push({ createdAt: range });
    if (q.search) {
      and.push({
        OR: [{ description: ilike(q.search) }, { actorLabel: ilike(q.search) }, { action: ilike(q.search) }, { ip: { contains: q.search } }],
      });
    }
    return { AND: and };
  }
}
