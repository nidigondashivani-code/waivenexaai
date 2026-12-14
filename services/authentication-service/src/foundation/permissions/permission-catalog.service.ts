import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import {
  PERMISSION_ACTIONS,
  PERMISSION_CATALOG,
  ROLE_LABELS,
  ROLE_RANK,
  isSystemPermission,
  roleSatisfies,
  type Role,
} from '../../common/rbac/rbac.js';
import type { Actor } from './actor.js';

export interface CatalogEntry {
  key: string;
  name: string;
  module: string;
  description: string | null;
  /** Defined in code (rbac.ts) vs. by this organization */
  system: boolean;
  /** "read" / "create" / … or null for special permissions (matrix column) */
  action: string | null;
  /** Custom permission id (null for system permissions) */
  id: string | null;
}

export interface CatalogGroup {
  module: string;
  permissions: CatalogEntry[];
}

const actionOf = (key: string): string | null => {
  const action = key.split(':')[1] ?? '';
  return (PERMISSION_ACTIONS as readonly string[]).includes(action) ? action : null;
};

export const SYSTEM_ENTRIES: CatalogEntry[] = PERMISSION_CATALOG.map((p) => ({
  key: p.key,
  name: p.name,
  module: p.module,
  description: p.description,
  system: true,
  action: actionOf(p.key),
  id: null,
}));

/**
 * The permission catalog of one organization (system permissions from rbac.ts plus the
 * organization's custom permissions) and the two rules every role/permission change obeys:
 *   - only known permission keys can be granted (`assertKnown`)
 *   - nobody can grant a permission they don't hold themselves (`assertCanGrant`), and nobody can
 *     change the access of someone who outranks them (`assertCanManage`).
 */
@Injectable()
export class PermissionCatalogService {
  constructor(private readonly prisma: PrismaService) {}

  customPermissions(organizationId: string) {
    return this.prisma.permission.findMany({ where: { organizationId }, orderBy: [{ module: 'asc' }, { key: 'asc' }] });
  }

  async entries(organizationId: string): Promise<CatalogEntry[]> {
    const custom = await this.customPermissions(organizationId);
    return [
      ...SYSTEM_ENTRIES,
      ...custom.map((p) => ({
        key: p.key,
        name: p.name,
        module: p.module,
        description: p.description ?? null,
        system: false,
        action: actionOf(p.key),
        id: p.id,
      })),
    ];
  }

  /** Entries grouped by module, system modules first (catalog order), then custom modules A–Z. */
  async groups(organizationId: string): Promise<CatalogGroup[]> {
    return groupEntries(await this.entries(organizationId));
  }

  /** Throws 400 UNKNOWN_PERMISSION unless every key is a system or organization permission. */
  async assertKnown(organizationId: string, keys: Iterable<string>): Promise<void> {
    const list = [...new Set(keys)];
    const nonSystem = list.filter((k) => !isSystemPermission(k));
    if (nonSystem.length === 0) return;
    const found = await this.prisma.permission.findMany({ where: { organizationId, key: { in: nonSystem } }, select: { key: true } });
    const ok = new Set(found.map((p) => p.key));
    const unknown = nonSystem.filter((k) => !ok.has(k));
    if (unknown.length) {
      throw new BadRequestException({
        message: `Unknown permission${unknown.length > 1 ? 's' : ''}: ${unknown.join(', ')}`,
        code: 'UNKNOWN_PERMISSION',
        details: { permissions: unknown },
      });
    }
  }

  /**
   * Privilege-escalation guard: the actor must hold every permission being granted. The owner may
   * grant anything; organization admins may also grant the organization's custom permissions
   * (they are not part of any base role, so nobody would hold them otherwise).
   */
  assertCanGrant(actor: Actor, keys: Iterable<string>): void {
    if (actor.principal === 'user' && actor.role === 'OWNER') return;
    const adminForCustom = actor.principal === 'user' && roleSatisfies(actor.role, 'ADMIN');
    const missing = [...new Set(keys)].filter((k) => !actor.permissions.has(k) && !(adminForCustom && !isSystemPermission(k)));
    if (missing.length) {
      throw new ForbiddenException({
        message: `You can't grant permissions you don't have yourself: ${missing.join(', ')}`,
        code: 'PERMISSION_ESCALATION',
        details: { permissions: missing },
      });
    }
  }

  /** Hierarchy guard: you can't change the access of someone whose base role outranks yours. */
  assertCanManage(actor: Actor, targetRole: Role): void {
    if (actor.principal === 'user' && roleSatisfies(actor.role, targetRole)) return;
    if (actor.principal === 'api_key' && ROLE_RANK[targetRole] < ROLE_RANK.ADMIN) return;
    throw new ForbiddenException({
      message: `You can't change the access of a ${ROLE_LABELS[targetRole].name}`,
      code: 'ROLE_HIERARCHY',
    });
  }
}

export function groupEntries(entries: CatalogEntry[]): CatalogGroup[] {
  const groups = new Map<string, CatalogEntry[]>();
  const systemModules = new Set(SYSTEM_ENTRIES.map((e) => e.module));
  for (const e of entries.filter((x) => x.system)) groups.set(e.module, [...(groups.get(e.module) ?? []), e]);
  const custom = entries.filter((x) => !x.system).sort((a, b) => a.module.localeCompare(b.module) || a.key.localeCompare(b.key));
  for (const e of custom.filter((x) => systemModules.has(x.module))) groups.get(e.module)!.push(e);
  for (const e of custom.filter((x) => !systemModules.has(x.module))) groups.set(e.module, [...(groups.get(e.module) ?? []), e]);
  return [...groups].map(([module, permissions]) => ({ module, permissions }));
}
