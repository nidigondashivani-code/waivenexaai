import { Injectable } from '@nestjs/common';
import { CacheService } from '../cache/cache.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { computeEffectivePermissions, type Role } from './rbac.js';

const TTL_SECONDS = 120;

/**
 * Effective permissions of a member: base role ∪ custom roles ∪ ALLOW − DENY (see rbac.ts).
 * Cached per organization generation: any role / assignment / override change calls
 * `invalidate(organizationId)`, which orphans every cached entry of that organization at once.
 */
@Injectable()
export class PermissionResolver {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {}

  async forMember(organizationId: string, userId: string, role: Role): Promise<Set<string>> {
    const gen = await this.cache.generation(`perm:${organizationId}`);
    const list = await this.cache.wrap(`perm:${organizationId}:${gen}:${userId}:${role}`, TTL_SECONDS, async () => {
      const [assignments, overrides] = await Promise.all([
        this.prisma.userRole.findMany({
          where: { organizationId, userId },
          include: { role: { select: { permissions: true } } },
        }),
        this.prisma.userPermission.findMany({ where: { organizationId, userId } }),
      ]);
      return [
        ...computeEffectivePermissions(role, {
          rolePermissions: assignments.flatMap((a) => a.role.permissions),
          allow: overrides.filter((o) => o.effect === 'ALLOW').map((o) => o.permission),
          deny: overrides.filter((o) => o.effect === 'DENY').map((o) => o.permission),
        }),
      ];
    });
    return new Set(list);
  }

  /** Call after changing roles, role assignments, overrides or a member's base role. */
  invalidate(organizationId: string): Promise<void> {
    return this.cache.bumpGeneration(`perm:${organizationId}`);
  }
}
