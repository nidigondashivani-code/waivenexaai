import { Injectable } from '@nestjs/common';
import { ilike } from '../../common/http/pagination.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SEARCH_TYPES, type SearchQueryDto, type SearchResult, type SearchType } from './dto/search.dto.js';

/** Permission needed to see each result type (same as the module's own list endpoint). */
export const SEARCH_PERMISSIONS: Record<SearchType, string> = {
  user: 'member:read',
  team: 'team:read',
  department: 'department:read',
  apikey: 'apikey:read',
  workspace: 'workspace:read',
  webhook: 'webhook:read',
  integration: 'integration:read',
  file: 'storage:read',
  role: 'role:read',
};

/** Dashboard routes (apps/web/config/routes.ts); results deep-link with `?id=` to open the record. */
const ROUTES: Record<SearchType, string> = {
  user: '/dashboard/users',
  team: '/dashboard/teams',
  department: '/dashboard/departments',
  apikey: '/dashboard/api-keys',
  workspace: '/dashboard/workspaces',
  webhook: '/dashboard/webhooks',
  integration: '/dashboard/integrations',
  file: '/dashboard/storage',
  role: '/dashboard/roles',
};

const href = (type: SearchType, id: string) => `${ROUTES[type]}?id=${encodeURIComponent(id)}`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const titleCase = (s: string) => s.toLowerCase().replace(/(^|[_\s-])(\w)/g, (_m, sep: string, c: string) => (sep ? ' ' : '') + c.toUpperCase());

interface Caller {
  permissions: ReadonlySet<string>;
  userId: string | null;
}

/**
 * Global search across the Foundation's records. Each type is searched only when the caller may
 * list it, every query is tenant-scoped, and each type returns at most `limit` results.
 */
@Injectable()
export class SearchService {
  constructor(private readonly prisma: PrismaService) {}

  async search(organizationId: string, dto: SearchQueryDto, caller: Caller): Promise<{ results: SearchResult[] }> {
    const wanted = dto.types?.length ? dto.types : [...SEARCH_TYPES];
    const allowed = wanted.filter((t) => caller.permissions.has(SEARCH_PERMISSIONS[t]));
    const q = dto.q;
    const take = dto.limit;
    const groups = await Promise.all(allowed.map((t) => this.byType(t, organizationId, q, take, caller)));
    return { results: groups.flat() };
  }

  private byType(type: SearchType, organizationId: string, q: string, take: number, caller: Caller): Promise<SearchResult[]> {
    switch (type) {
      case 'user':
        return this.users(organizationId, q, take);
      case 'team':
        return this.teams(organizationId, q, take);
      case 'department':
        return this.departments(organizationId, q, take);
      case 'apikey':
        return this.apiKeys(organizationId, q, take, caller.userId);
      case 'workspace':
        return this.workspaces(organizationId, q, take);
      case 'webhook':
        return this.webhooks(organizationId, q, take);
      case 'integration':
        return this.integrations(organizationId, q, take);
      case 'file':
        return this.files(organizationId, q, take);
      case 'role':
        return this.roles(organizationId, q, take);
    }
  }

  private async users(organizationId: string, q: string, take: number): Promise<SearchResult[]> {
    const rows = await this.prisma.membership.findMany({
      where: { organizationId, status: { not: 'DEACTIVATED' }, user: { OR: [{ name: ilike(q) }, { email: ilike(q) }] } },
      include: { user: { select: { id: true, name: true, email: true } } },
      orderBy: { createdAt: 'asc' },
      take,
    });
    return rows.map((m) => ({
      type: 'user',
      id: m.user.id,
      title: m.user.name,
      subtitle: m.status === 'INVITED' ? `${m.user.email} · Invited` : m.user.email,
      href: href('user', m.user.id),
    }));
  }

  private async teams(organizationId: string, q: string, take: number): Promise<SearchResult[]> {
    const rows = await this.prisma.team.findMany({
      where: { organizationId, OR: [{ name: ilike(q) }, { description: ilike(q) }] },
      include: { _count: { select: { members: true } } },
      orderBy: { name: 'asc' },
      take,
    });
    return rows.map((t) => ({ type: 'team', id: t.id, title: t.name, subtitle: plural(t._count.members, 'member'), href: href('team', t.id) }));
  }

  private async departments(organizationId: string, q: string, take: number): Promise<SearchResult[]> {
    const rows = await this.prisma.department.findMany({
      where: { organizationId, OR: [{ name: ilike(q) }, { description: ilike(q) }] },
      include: { _count: { select: { members: { where: { status: 'ACTIVE' } } } } },
      orderBy: { name: 'asc' },
      take,
    });
    return rows.map((d) => ({ type: 'department', id: d.id, title: d.name, subtitle: plural(d._count.members, 'member'), href: href('department', d.id) }));
  }

  /** Organization keys, plus the caller's own personal tokens (never other people's). */
  private async apiKeys(organizationId: string, q: string, take: number, userId: string | null): Promise<SearchResult[]> {
    const rows = await this.prisma.apiKey.findMany({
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
    return rows.map((k) => ({
      type: 'apikey',
      id: k.id,
      title: k.name,
      subtitle: `${k.prefix}…${k.kind === 'PERSONAL' ? ' · Personal' : ''}${k.revokedAt ? ' · Revoked' : ''}`,
      href: href('apikey', k.id),
    }));
  }

  private async workspaces(organizationId: string, q: string, take: number): Promise<SearchResult[]> {
    const rows = await this.prisma.workspace.findMany({
      where: { organizationId, OR: [{ name: ilike(q) }, { slug: ilike(q) }, { description: ilike(q) }] },
      select: { id: true, name: true, slug: true, status: true },
      orderBy: { name: 'asc' },
      take,
    });
    return rows.map((w) => ({
      type: 'workspace',
      id: w.id,
      title: w.name,
      subtitle: `/${w.slug}${w.status === 'ARCHIVED' ? ' · Archived' : ''}`,
      href: href('workspace', w.id),
    }));
  }

  private async webhooks(organizationId: string, q: string, take: number): Promise<SearchResult[]> {
    const rows = await this.prisma.webhook.findMany({
      where: { organizationId, OR: [{ url: ilike(q) }, { description: ilike(q) }] },
      select: { id: true, url: true, description: true, status: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
    return rows.map((w) => ({
      type: 'webhook',
      id: w.id,
      title: w.description || w.url,
      subtitle: w.description ? `${w.url} · ${titleCase(w.status)}` : titleCase(w.status),
      href: href('webhook', w.id),
    }));
  }

  private async integrations(organizationId: string, q: string, take: number): Promise<SearchResult[]> {
    const rows = await this.prisma.integration.findMany({
      where: { organizationId, OR: [{ provider: ilike(q) }, { accountLabel: ilike(q) }] },
      select: { id: true, provider: true, accountLabel: true, status: true },
      orderBy: { provider: 'asc' },
      take,
    });
    return rows.map((i) => ({
      type: 'integration',
      id: i.id,
      title: titleCase(i.provider),
      subtitle: [i.accountLabel, titleCase(i.status)].filter(Boolean).join(' · '),
      href: href('integration', i.provider),
    }));
  }

  private async files(organizationId: string, q: string, take: number): Promise<SearchResult[]> {
    const rows = await this.prisma.storedFile.findMany({
      where: { organizationId, deletedAt: null, name: ilike(q) },
      select: { id: true, name: true, mimeType: true, size: true },
      orderBy: { createdAt: 'desc' },
      take,
    });
    return rows.map((f) => ({ type: 'file', id: f.id, title: f.name, subtitle: `${f.mimeType} · ${formatBytes(f.size)}`, href: href('file', f.id) }));
  }

  private async roles(organizationId: string, q: string, take: number): Promise<SearchResult[]> {
    const rows = await this.prisma.role.findMany({
      where: { organizationId, OR: [{ name: ilike(q) }, { key: ilike(q) }, { description: ilike(q) }] },
      select: { id: true, name: true, key: true, permissions: true },
      orderBy: { name: 'asc' },
      take,
    });
    return rows.map((r) => ({ type: 'role', id: r.id, title: r.name, subtitle: `Custom role · ${plural(r.permissions.length, 'permission')}`, href: href('role', r.id) }));
  }
}

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}
