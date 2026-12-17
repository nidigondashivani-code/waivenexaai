import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { ApiKey, Prisma } from '../../../generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '../../../common/http/pagination.js';
import { USER_SUMMARY_SELECT, toUserSummary, type UserSummary } from '../../shared/entities/user-summary.js';
import { API_KEY_SORT, type ApiKeyStatus, type ListApiKeysQueryDto } from '../dto/api-key.dto.js';

export type ApiKeyKindName = 'ORGANIZATION' | 'PERSONAL';

/** `where` for a key status at time `now`. */
export function statusWhere(status: ApiKeyStatus | undefined, now = new Date()): Prisma.ApiKeyWhereInput {
  switch (status) {
    case 'active':
      return { revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
    case 'revoked':
      return { revokedAt: { not: null } };
    case 'expired':
      return { revokedAt: null, expiresAt: { lte: now } };
    default:
      return {};
  }
}

/**
 * Data access for API keys (organization keys and personal access tokens). Every query is scoped
 * by organizationId (and kind / owner where relevant).
 */
@Injectable()
export class ApiKeysRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** The organization's custom permissions (possible key scopes besides the system catalog). */
  customPermissions(organizationId: string) {
    return this.prisma.permission.findMany({ where: { organizationId }, orderBy: [{ module: 'asc' }, { key: 'asc' }] });
  }

  async findPage(
    scope: { organizationId: string; kind: ApiKeyKindName; userId?: string },
    q: ListApiKeysQueryDto,
  ): Promise<[ApiKey[], number]> {
    const and: Prisma.ApiKeyWhereInput[] = [statusWhere(q.status)];
    if (q.search) and.push({ OR: [{ name: ilike(q.search) }, { description: ilike(q.search) }, { prefix: { startsWith: q.search } }] });
    const where: Prisma.ApiKeyWhereInput = {
      organizationId: scope.organizationId,
      kind: scope.kind,
      ...(scope.userId ? { userId: scope.userId } : {}),
      AND: and,
    };
    return Promise.all([
      this.prisma.apiKey.findMany({ where, orderBy: [sortArgs(q, API_KEY_SORT, 'createdAt'), { id: 'asc' }], ...pageArgs(q) }),
      this.prisma.apiKey.count({ where }),
    ]);
  }

  findById(organizationId: string, id: string, kind?: ApiKeyKindName): Promise<ApiKey | null> {
    return this.prisma.apiKey.findFirst({ where: { id, organizationId, ...(kind ? { kind } : {}) } });
  }

  create(data: Prisma.ApiKeyUncheckedCreateInput): Promise<ApiKey> {
    return this.prisma.apiKey.create({ data });
  }

  update(id: string, data: Prisma.ApiKeyUncheckedUpdateInput): Promise<ApiKey> {
    return this.prisma.apiKey.update({ where: { id }, data });
  }

  delete(id: string): Promise<ApiKey> {
    return this.prisma.apiKey.delete({ where: { id } });
  }

  /** Creators of the given keys, by user id. */
  async creators(rows: { createdById: string | null }[]): Promise<Map<string, UserSummary>> {
    const ids = [...new Set(rows.map((r) => r.createdById).filter((id): id is string => !!id))];
    if (!ids.length) return new Map();
    const users = await this.prisma.user.findMany({ where: { id: { in: ids } }, select: USER_SUMMARY_SELECT });
    return new Map(users.map((u) => [u.id, toUserSummary(u)!]));
  }

  dailyUsage(apiKeyId: string, since: Date) {
    return this.prisma.apiKeyUsage.findMany({ where: { apiKeyId, date: { gte: since } }, orderBy: { date: 'asc' } });
  }

  recentRequests(organizationId: string, apiKeyId: string, take = 25) {
    return this.prisma.apiRequestLog.findMany({ where: { organizationId, apiKeyId }, orderBy: { createdAt: 'desc' }, take });
  }
}
