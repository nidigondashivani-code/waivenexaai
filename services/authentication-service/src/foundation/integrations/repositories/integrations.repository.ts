import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client.js';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { USER_SUMMARY_SELECT, type UserSummary } from '../../shared/entities/user-summary.js';

export type IntegrationRow = Prisma.IntegrationGetPayload<object>;

/** Data access for integration connections (one row per organization and provider). */
@Injectable()
export class IntegrationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findAll(organizationId: string): Promise<IntegrationRow[]> {
    return this.prisma.integration.findMany({ where: { organizationId } });
  }

  find(organizationId: string, provider: string): Promise<IntegrationRow | null> {
    return this.prisma.integration.findUnique({ where: { organizationId_provider: { organizationId, provider } } });
  }

  upsert(organizationId: string, provider: string, data: Omit<Prisma.IntegrationUncheckedCreateInput, 'organizationId' | 'provider'>) {
    return this.prisma.integration.upsert({
      where: { organizationId_provider: { organizationId, provider } },
      create: { organizationId, provider, ...data },
      update: data,
    });
  }

  update(id: string, data: Prisma.IntegrationUncheckedUpdateInput) {
    return this.prisma.integration.update({ where: { id }, data });
  }

  async users(ids: (string | null)[]): Promise<Map<string, UserSummary>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];
    if (!unique.length) return new Map();
    const rows = await this.prisma.user.findMany({ where: { id: { in: unique } }, select: USER_SUMMARY_SELECT });
    return new Map(rows.map((u) => [u.id, { id: u.id, name: u.name, email: u.email, avatarUrl: u.avatarUrl ?? null }]));
  }
}
