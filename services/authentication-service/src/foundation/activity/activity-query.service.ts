import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { EVENT_CATALOG } from '../../common/events/event-catalog.js';
import { ilike, pageArgs, paginated, sortArgs } from '../../common/http/pagination.js';
import { parseUserAgent } from '../../common/http/user-agent.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { UserSummary } from '../shared/user-summary.js';
import { loadActors } from './actors.js';
import { ACTIVITY_CATEGORIES, ACTIVITY_SORT, type ActivityFilterDto } from './dto/activity.dto.js';
import { EXPORT_LIMIT, dateRange } from './log-filters.js';

type ActivityRow = Prisma.ActivityLogGetPayload<object>;

export function toActivityView(row: ActivityRow, actors: Map<string, UserSummary>) {
  const ua = parseUserAgent(row.userAgent);
  return {
    id: row.id,
    category: row.category,
    action: row.action,
    description: row.description,
    actor: {
      type: row.actorUserId ? ('user' as const) : row.actorApiKeyId ? ('api_key' as const) : ('system' as const),
      user: row.actorUserId ? (actors.get(row.actorUserId) ?? null) : null,
      apiKeyId: row.actorApiKeyId ?? null,
      label: row.actorLabel ?? null,
    },
    target: row.targetType && row.targetId ? { type: row.targetType, id: row.targetId } : null,
    ip: row.ip ?? null,
    userAgent: row.userAgent ?? null,
    browser: ua.label,
    /** Account-level entries (sign-ins / sign-outs) are not tied to one organization. */
    scope: row.organizationId ? ('organization' as const) : ('account' as const),
    createdAt: row.createdAt,
  };
}
export type ActivityView = ReturnType<typeof toActivityView>;

const CATEGORY_LABELS: Record<(typeof ACTIVITY_CATEGORIES)[number], string> = {
  AUTH: 'Logins & logouts',
  USER: 'User actions',
  ORGANIZATION: 'Organization changes',
  API: 'API & developer',
  SYSTEM: 'System events',
  SECURITY: 'Security',
};

/**
 * Read side of the activity timeline. An organization's timeline is its own entries plus the
 * account-level entries (sign-ins, sign-outs, password / 2FA changes) of its current members.
 */
@Injectable()
export class ActivityQueryService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string, q: ActivityFilterDto) {
    const where = await this.where(organizationId, q);
    const [rows, total] = await Promise.all([
      this.prisma.activityLog.findMany({ where, orderBy: [sortArgs(q, ACTIVITY_SORT, 'createdAt'), { id: 'desc' }], ...pageArgs(q) }),
      this.prisma.activityLog.count({ where }),
    ]);
    const actors = await loadActors(this.prisma, rows.map((r) => r.actorUserId));
    return paginated(rows.map((r) => toActivityView(r, actors)), total, q);
  }

  /** Most recent entries (dashboard feed). */
  async recent(organizationId: string, take = 10): Promise<ActivityView[]> {
    // One query per part of the scope: each reads the newest rows straight from the (organizationId, createdAt)
    // index, where a single OR query would sort the organization's whole history.
    const { OR: parts } = await this.scope(organizationId);
    const newest = await Promise.all(
      parts.map((where) => this.prisma.activityLog.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take })),
    );
    const rows = newest
      .flat()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .slice(0, take);
    const actors = await loadActors(this.prisma, rows.map((r) => r.actorUserId));
    return rows.map((r) => toActivityView(r, actors));
  }

  async get(organizationId: string, id: string) {
    const scope = await this.scope(organizationId);
    const row = await this.prisma.activityLog.findFirst({ where: { AND: [scope, { id }] } });
    if (!row) throw new NotFoundException({ message: 'Activity entry not found', code: 'ACTIVITY_NOT_FOUND' });
    const actors = await loadActors(this.prisma, [row.actorUserId]);
    return { ...toActivityView(row, actors), metadata: (row.metadata ?? null) as Record<string, unknown> | null };
  }

  /** Rows for CSV export (same filters as the list, newest first, capped). */
  async exportRows(organizationId: string, q: ActivityFilterDto): Promise<ActivityView[]> {
    const where = await this.where(organizationId, q);
    const rows = await this.prisma.activityLog.findMany({ where, orderBy: [sortArgs(q, ACTIVITY_SORT, 'createdAt'), { id: 'desc' }], take: EXPORT_LIMIT });
    const actors = await loadActors(this.prisma, rows.map((r) => r.actorUserId));
    return rows.map((r) => toActivityView(r, actors));
  }

  /** Filter options for the dashboard: categories and the known action types. */
  facets() {
    return {
      categories: ACTIVITY_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
      actions: EVENT_CATALOG.map((d) => ({ value: d.type, label: d.description, group: d.group, category: d.category })),
    };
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
