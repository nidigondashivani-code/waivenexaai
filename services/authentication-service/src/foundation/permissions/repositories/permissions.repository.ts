import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { USER_SUMMARY_SELECT } from '../../shared/entities/user-summary.js';

/**
 * Data access for custom permissions, per-user ALLOW / DENY overrides and the role rows the
 * permission matrix edits. Every query is scoped by organizationId.
 */
@Injectable()
export class PermissionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ── Custom permissions ────────────────────────────────────────────────────

  customPermissions(organizationId: string) {
    return this.prisma.permission.findMany({ where: { organizationId }, orderBy: [{ module: 'asc' }, { key: 'asc' }] });
  }

  /** Keys among `keys` that exist as custom permissions of the organization. */
  async existingKeys(organizationId: string, keys: string[]): Promise<string[]> {
    const found = await this.prisma.permission.findMany({ where: { organizationId, key: { in: keys } }, select: { key: true } });
    return found.map((p) => p.key);
  }

  findPermission(organizationId: string, id: string) {
    return this.prisma.permission.findFirst({ where: { id, organizationId } });
  }

  createPermission(data: { organizationId: string; key: string; name: string; module: string; description: string | null }) {
    return this.prisma.permission.create({ data });
  }

  updatePermission(id: string, data: { name?: string; module?: string; description?: string | null }) {
    return this.prisma.permission.update({ where: { id }, data });
  }

  /** Deletes a custom permission and removes it from the given roles and every user override, atomically. */
  async deletePermission(
    organizationId: string,
    id: string,
    key: string,
    roles: { id: string; permissions: string[] }[],
  ): Promise<void> {
    await this.prisma.$transaction([
      ...roles.map((r) => this.prisma.role.update({ where: { id: r.id }, data: { permissions: r.permissions.filter((k) => k !== key) } })),
      this.prisma.userPermission.deleteMany({ where: { organizationId, permission: key } }),
      this.prisma.permission.delete({ where: { id } }),
    ]);
  }

  // ── Roles ─────────────────────────────────────────────────────────────────

  rolePermissionSets(organizationId: string) {
    return this.prisma.role.findMany({ where: { organizationId }, select: { permissions: true } });
  }

  rolesWithPermission(organizationId: string, key: string) {
    return this.prisma.role.findMany({ where: { organizationId, permissions: { has: key } } });
  }

  rolesByName(organizationId: string) {
    return this.prisma.role.findMany({ where: { organizationId }, orderBy: { name: 'asc' } });
  }

  rolesByIds(organizationId: string, ids: string[]) {
    return this.prisma.role.findMany({ where: { organizationId, id: { in: ids } } });
  }

  /** Sets the permission lists of several roles in one transaction; returns the updated roles in order. */
  setRolePermissions(updates: { roleId: string; permissions: string[] }[]) {
    return this.prisma.$transaction(
      updates.map((u) => this.prisma.role.update({ where: { id: u.roleId }, data: { permissions: u.permissions } })),
    );
  }

  // ── Members, role assignments & overrides ─────────────────────────────────

  findMember(organizationId: string, userId: string) {
    return this.prisma.membership.findFirst({
      where: { organizationId, userId, status: { not: 'DEACTIVATED' } },
      include: { user: { select: USER_SUMMARY_SELECT } },
    });
  }

  roleAssignments(organizationId: string, userId: string) {
    return this.prisma.userRole.findMany({
      where: { organizationId, userId },
      include: { role: { select: { id: true, key: true, name: true, color: true, permissions: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  overrides(organizationId: string, userId: string) {
    return this.prisma.userPermission.findMany({ where: { organizationId, userId }, orderBy: { createdAt: 'asc' } });
  }

  findOverride(organizationId: string, userId: string, permission: string) {
    return this.prisma.userPermission.findUnique({
      where: { organizationId_userId_permission: { organizationId, userId, permission } },
    });
  }

  findOverrideFirst(organizationId: string, userId: string, permission: string) {
    return this.prisma.userPermission.findFirst({ where: { organizationId, userId, permission } });
  }

  updateOverride(organizationId: string, userId: string, permission: string, data: { effect: 'ALLOW' | 'DENY'; grantedById: string | null }) {
    return this.prisma.userPermission.update({
      where: { organizationId_userId_permission: { organizationId, userId, permission } },
      data,
    });
  }

  createOverride(data: { organizationId: string; userId: string; permission: string; effect: 'ALLOW' | 'DENY'; grantedById: string | null }) {
    return this.prisma.userPermission.create({ data });
  }

  deleteOverride(id: string) {
    return this.prisma.userPermission.delete({ where: { id } });
  }
}
