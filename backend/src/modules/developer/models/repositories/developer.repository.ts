import { Injectable } from '@nestjs/common';
import { PrismaService } from '#prisma/prisma.service.js';
import type { OAuthApp, Prisma } from '#prisma/generated/prisma/client.js';
import { ilike, pageArgs } from '#common/controllers/http/pagination.js';
import { statusWhere } from '#modules/developer/apikeys/models/repositories/apikeys.repository.js';
import type { ListApiLogsQueryDto } from '../dto/developer.dto.js';

const STATUS_RANGES = { '2xx': [200, 300], '3xx': [300, 400], '4xx': [400, 500], '5xx': [500, 600] } as const;

/** Data access for the developer portal (OAuth apps, request logs, overview counters). */
@Injectable()
export class DeveloperRepository {
  constructor(private readonly prisma: PrismaService) {}

  oauthApps(organizationId: string): Promise<OAuthApp[]> {
    return this.prisma.oAuthApp.findMany({ where: { organizationId }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }] });
  }

  findOAuthApp(organizationId: string, id: string): Promise<OAuthApp | null> {
    return this.prisma.oAuthApp.findFirst({ where: { id, organizationId } });
  }

  createOAuthApp(data: Prisma.OAuthAppUncheckedCreateInput): Promise<OAuthApp> {
    return this.prisma.oAuthApp.create({ data });
  }

  updateOAuthApp(id: string, data: Prisma.OAuthAppUncheckedUpdateInput): Promise<OAuthApp> {
    return this.prisma.oAuthApp.update({ where: { id }, data });
  }

  deleteOAuthApp(id: string): Promise<OAuthApp> {
    return this.prisma.oAuthApp.delete({ where: { id } });
  }

  async logPage(organizationId: string, q: ListApiLogsQueryDto) {
    const createdAt: Prisma.DateTimeFilter = {
      ...(q.from ? { gte: new Date(q.from) } : {}),
      ...(q.to ? { lte: new Date(q.to) } : {}),
    };
    const range = q.statusClass ? STATUS_RANGES[q.statusClass] : null;
    const where: Prisma.ApiRequestLogWhereInput = {
      organizationId,
      ...(q.method ? { method: q.method } : {}),
      ...(range ? { statusCode: { gte: range[0], lt: range[1] } } : {}),
      ...(q.apiKeyId ? { apiKeyId: q.apiKeyId } : {}),
      ...(q.search ? { path: ilike(q.search) } : {}),
      ...(q.from || q.to ? { createdAt } : {}),
    };
    return Promise.all([
      this.prisma.apiRequestLog.findMany({
        where,
        include: { apiKey: { select: { id: true, name: true, prefix: true, kind: true } } },
        orderBy: [{ createdAt: q.order }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.apiRequestLog.count({ where }),
    ]);
  }

  async counts(organizationId: string, userId: string | null) {
    const since = new Date(Date.now() - 86_400_000);
    const [apiKeys, personalTokens, oauthApps, webhooks, requests24h, errors24h] = await Promise.all([
      this.prisma.apiKey.count({ where: { organizationId, kind: 'ORGANIZATION', ...statusWhere('active') } }),
      userId ? this.prisma.apiKey.count({ where: { organizationId, kind: 'PERSONAL', userId, ...statusWhere('active') } }) : Promise.resolve(0),
      this.prisma.oAuthApp.count({ where: { organizationId } }),
      this.prisma.webhook.count({ where: { organizationId } }),
      this.prisma.apiRequestLog.count({ where: { organizationId, createdAt: { gte: since } } }),
      this.prisma.apiRequestLog.count({ where: { organizationId, createdAt: { gte: since }, statusCode: { gte: 400 } } }),
    ]);
    return { apiKeys, personalTokens, oauthApps, webhooks, requests24h, errors24h };
  }
}
