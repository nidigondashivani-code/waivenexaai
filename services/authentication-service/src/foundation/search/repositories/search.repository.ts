import { Injectable } from '@nestjs/common';
import { ilike } from '../../../common/http/pagination.js';
import { PrismaService } from '../../../prisma/prisma.service.js';

/** Tenant-scoped lookups behind global search; each returns at most `take` rows matching `q`. */
@Injectable()
export class SearchRepository {
  constructor(private readonly prisma: PrismaService) {}

  users(organizationId: string, q: string, take: number) {
    return this.prisma.membership.findMany({
      where: { organizationId, status: { not: 'DEACTIVATED' }, user: { OR: [{ name: ilike(q) }, { email: ilike(q) }] } },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'asc' },
      take,
    });
  }

  teams(organizationId: string, q: string, take: number) {
    return this.prisma.team.findMany({
      where: { organizationId, OR: [{ name: ilike(q) }, { description: ilike(q) }] },
      include: { _count: { select: { members: true } } },
      orderBy: { name: 'asc' },
      take,
    });
  }

  departments(organizationId: string, q: string, take: number) {
    return this.prisma.department.findMany({
      where: { organizationId, OR: [{ name: ilike(q) }, { description: ilike(q) }] },
      include: { _count: { select: { members: { where: { status: 'ACTIVE' } } } } },
      orderBy: { name: 'asc' },
      take,
    });
  }

  apiKeys(organizationId: string, q: string, take: number, userId: string | null) {
    return this.prisma.apiKey.findMany({
      where: {
        organizationId,
        AND: [
          { OR: [{ kind: 'ORGANIZATION' }, ...(userId ? [{ kind: 'PERSONAL' as const, userId }] : [])] },
          { OR: [{ name: ilike(q) }, { prefix: { startsWith: q } }] },
        ],
      },
      select: { id: true, name: true, prefix: true, revokedAt: true, kind: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  workspaces(organizationId: string, q: string, take: number) {
    return this.prisma.workspace.findMany({
      where: { organizationId, OR: [{ name: ilike(q) }, { slug: ilike(q) }, { description: ilike(q) }] },
      select: { id: true, name: true, slug: true, status: true },
      orderBy: { name: 'asc' },
      take,
    });
  }

  webhooks(organizationId: string, q: string, take: number) {
    return this.prisma.webhook.findMany({
      where: { organizationId, OR: [{ url: ilike(q) }, { description: ilike(q) }] },
      select: { id: true, url: true, description: true, status: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  integrations(organizationId: string, q: string, take: number) {
    return this.prisma.integration.findMany({
      where: { organizationId, OR: [{ provider: ilike(q) }, { accountLabel: ilike(q) }] },
      select: { id: true, provider: true, accountLabel: true, status: true },
      orderBy: { provider: 'asc' },
      take,
    });
  }

  files(organizationId: string, q: string, take: number) {
    return this.prisma.storedFile.findMany({
      where: { organizationId, deletedAt: null, name: ilike(q) },
      select: { id: true, name: true, mimeType: true, size: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
  }

  roles(organizationId: string, q: string, take: number) {
    return this.prisma.role.findMany({
      where: { organizationId, OR: [{ name: ilike(q) }, { key: ilike(q) }, { description: ilike(q) }] },
      select: { id: true, name: true, key: true, permissions: true },
      orderBy: { name: 'asc' },
      take,
    });
  }
}
