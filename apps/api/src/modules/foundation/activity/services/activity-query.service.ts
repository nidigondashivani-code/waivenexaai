import { Injectable, NotFoundException } from '@nestjs/common';
import { EVENT_CATALOG } from '#common/services/events/event-catalog.js';
import { paginated } from '#common/controllers/http/pagination.js';
import { parseUserAgent } from '#common/controllers/http/user-agent.js';
import type { UserSummary } from '#shared/models/entities/user-summary.js';
import { MemberDirectoryService } from '#shared/services/member-directory.service.js';
import { ActivityRepository, type ActivityRow } from '../models/repositories/activity.repository.js';
import { ACTIVITY_CATEGORIES, type ActivityFilterDto } from '../models/dto/activity.dto.js';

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
  constructor(
    private readonly repo: ActivityRepository,
    private readonly members: MemberDirectoryService,
  ) {}

  async list(organizationId: string, q: ActivityFilterDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    const actors = await this.members.loadActors(rows.map((r) => r.actorUserId));
    return paginated(rows.map((r) => toActivityView(r, actors)), total, q);
  }

  /** Most recent entries (dashboard feed). */
  async recent(organizationId: string, take = 10): Promise<ActivityView[]> {
    const newest = await this.repo.newestPerScopePart(organizationId, take);
    const rows = newest
      .flat()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1))
      .slice(0, take);
    const actors = await this.members.loadActors(rows.map((r) => r.actorUserId));
    return rows.map((r) => toActivityView(r, actors));
  }

  async get(organizationId: string, id: string) {
    const row = await this.repo.findInScope(organizationId, id);
    if (!row) throw new NotFoundException({ message: 'Activity entry not found', code: 'ACTIVITY_NOT_FOUND' });
    const actors = await this.members.loadActors([row.actorUserId]);
    return { ...toActivityView(row, actors), metadata: (row.metadata ?? null) as Record<string, unknown> | null };
  }

  /** Rows for CSV export (same filters as the list, newest first, capped). */
  async exportRows(organizationId: string, q: ActivityFilterDto): Promise<ActivityView[]> {
    const rows = await this.repo.findForExport(organizationId, q);
    const actors = await this.members.loadActors(rows.map((r) => r.actorUserId));
    return rows.map((r) => toActivityView(r, actors));
  }

  /** Filter options for the dashboard: categories and the known action types. */
  facets() {
    return {
      categories: ACTIVITY_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
      actions: EVENT_CATALOG.map((d) => ({ value: d.type, label: d.description, group: d.group, category: d.category })),
    };
  }
}
