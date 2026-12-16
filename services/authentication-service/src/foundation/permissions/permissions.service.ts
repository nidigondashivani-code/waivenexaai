import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { PermissionResolver } from '../../common/rbac/permission-resolver.service.js';
import {
  ROLE_LABELS,
  ROLE_PERMISSIONS,
  SYSTEM_ROLES,
  computeEffectivePermissions,
  isSystemPermission,
  type Role,
} from '../../common/rbac/rbac.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isUniqueViolation } from '../../prisma/prisma-errors.js';
import { AuditService } from '../audit/audit.service.js';
import { USER_SUMMARY_SELECT, toUserSummary } from '../shared/user-summary.js';
import type { Actor } from './actor.js';
import type { CreatePermissionDto, MatrixChangeDto, SetOverrideDto, UpdatePermissionDto } from './dto/permission.dto.js';
import { PermissionCatalogService, groupEntries } from './permission-catalog.service.js';

const MODULE = 'permissions';

type PermissionRow = { id: string; key: string; name: string; module: string; description: string | null; createdAt: Date; updatedAt: Date };

const toPermissionView = (p: PermissionRow, roleCount = 0) => ({
  id: p.id,
  key: p.key,
  name: p.name,
  module: p.module,
  description: p.description ?? null,
  roleCount,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
});

export type PermissionSource = 'BASE_ROLE' | 'CUSTOM_ROLE' | 'ALLOW' | 'DENY';

/**
 * Permissions: the organization's catalog and custom permissions, per-user ALLOW / DENY overrides,
 * the effective permissions of a member (with where each one comes from) and the roles × permissions
 * matrix. Every change invalidates the organization's cached effective permissions.
 */
@Injectable()
export class PermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: PermissionCatalogService,
    private readonly resolver: PermissionResolver,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  // ── Catalog & custom permissions ──────────────────────────────────────────

  async getCatalog(organizationId: string) {
    const groups = await this.catalog.groups(organizationId);
    const all = groups.flatMap((g) => g.permissions);
    return { groups, total: all.length, systemCount: all.filter((p) => p.system).length, customCount: all.filter((p) => !p.system).length };
  }

  async listCustom(organizationId: string) {
    const [rows, roles] = await Promise.all([
      this.catalog.customPermissions(organizationId),
      this.prisma.role.findMany({ where: { organizationId }, select: { permissions: true } }),
    ]);
    return { items: rows.map((p) => toPermissionView(p, roles.filter((r) => r.permissions.includes(p.key)).length)) };
  }

  async create(organizationId: string, dto: CreatePermissionDto) {
    if (isSystemPermission(dto.key)) {
      throw new ConflictException({ message: `"${dto.key}" is a system permission`, code: 'PERMISSION_RESERVED', details: { field: 'key' } });
    }
    let row: PermissionRow;
    try {
      row = await this.prisma.permission.create({
        data: { organizationId, key: dto.key, name: dto.name, module: dto.module, description: dto.description ?? null },
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictException({ message: `A permission "${dto.key}" already exists`, code: 'PERMISSION_EXISTS', details: { field: 'key' } });
      }
      throw err;
    }
    await this.audit.created(MODULE, 'Permission', row, organizationId);
    this.events.publish('permission.created', organizationId, { id: row.id, key: row.key, name: row.name }, { target: { type: 'permission', id: row.id } });
    return toPermissionView(row);
  }

  async update(organizationId: string, id: string, dto: UpdatePermissionDto) {
    const before = await this.requireCustom(organizationId, id);
    const after: PermissionRow = await this.prisma.permission.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.module !== undefined ? { module: dto.module } : {}),
        ...(dto.description !== undefined ? { description: dto.description } : {}),
      },
    });
    await this.audit.updated(MODULE, 'Permission', before, after, organizationId);
    this.events.publish('permission.updated', organizationId, { id, key: after.key, name: after.name }, { target: { type: 'permission', id } });
    return toPermissionView(after);
  }

  /** Deletes a custom permission and removes it from every role and user override. */
  async remove(organizationId: string, id: string) {
    const perm = await this.requireCustom(organizationId, id);
    const roles = await this.prisma.role.findMany({ where: { organizationId, permissions: { has: perm.key } } });
    await this.prisma.$transaction([
      ...roles.map((r) => this.prisma.role.update({ where: { id: r.id }, data: { permissions: r.permissions.filter((k) => k !== perm.key) } })),
      this.prisma.userPermission.deleteMany({ where: { organizationId, permission: perm.key } }),
      this.prisma.permission.delete({ where: { id } }),
    ]);
    await this.resolver.invalidate(organizationId);
    await this.audit.deleted(MODULE, 'Permission', perm, organizationId);
    this.events.publish('permission.deleted', organizationId, { id, key: perm.key, name: perm.name, roles: roles.length }, { target: { type: 'permission', id } });
    return { success: true };
  }

  // ── Per-user overrides & effective permissions ────────────────────────────

  async effective(organizationId: string, userId: string) {
    const member = await this.requireMember(organizationId, userId);
    const [entries, assignments, overrides] = await Promise.all([
      this.catalog.entries(organizationId),
      this.prisma.userRole.findMany({
        where: { organizationId, userId },
        include: { role: { select: { id: true, key: true, name: true, color: true, permissions: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.userPermission.findMany({ where: { organizationId, userId }, orderBy: { createdAt: 'asc' } }),
    ]);
    const role = member.role as Role;
    const allow = overrides.filter((o) => o.effect === 'ALLOW').map((o) => o.permission);
    const deny = overrides.filter((o) => o.effect === 'DENY').map((o) => o.permission);
    const granted = computeEffectivePermissions(role, { rolePermissions: assignments.flatMap((a) => a.role.permissions), allow, deny });
    const known = new Map(entries.map((e) => [e.key, e]));

    const permissions = entries.map((e) => {
      const sources: PermissionSource[] = [];
      if (ROLE_PERMISSIONS[role].has(e.key as never)) sources.push('BASE_ROLE');
      const viaRoles = assignments.filter((a) => a.role.permissions.includes(e.key)).map((a) => a.role.name);
      if (viaRoles.length) sources.push('CUSTOM_ROLE');
      if (allow.includes(e.key)) sources.push('ALLOW');
      if (deny.includes(e.key)) sources.push('DENY');
      return { ...e, granted: granted.has(e.key), sources, roles: viaRoles };
    });

    return {
      user: toUserSummary(member.user)!,
      membershipId: member.id,
      role,
      roleName: ROLE_LABELS[role].name,
      status: member.status,
      /** OWNER can never be restricted. */
      restrictable: role !== 'OWNER',
      customRoles: assignments.map((a) => ({ id: a.role.id, key: a.role.key, name: a.role.name, color: a.role.color, assignedAt: a.createdAt })),
      overrides: overrides.map((o) => ({
        id: o.id,
        permission: o.permission,
        effect: o.effect,
        name: known.get(o.permission)?.name ?? o.permission,
        module: known.get(o.permission)?.module ?? null,
        createdAt: o.createdAt,
      })),
      grantedCount: permissions.filter((p) => p.granted).length,
      permissions,
    };
  }

  async setOverride(organizationId: string, userId: string, dto: SetOverrideDto, actor: Actor) {
    const member = await this.requireMember(organizationId, userId);
    this.assertRestrictable(member.role as Role);
    this.catalog.assertCanManage(actor, member.role as Role);
    await this.catalog.assertKnown(organizationId, [dto.permission]);
    // Granting needs the permission yourself; so does taking it away (no blind restrictions).
    this.catalog.assertCanGrant(actor, [dto.permission]);

    const where = { organizationId_userId_permission: { organizationId, userId, permission: dto.permission } };
    const before = await this.prisma.userPermission.findUnique({ where });
    const after = before
      ? await this.prisma.userPermission.update({ where, data: { effect: dto.effect, grantedById: actor.userId } })
      : await this.prisma.userPermission.create({
          data: { organizationId, userId, permission: dto.permission, effect: dto.effect, grantedById: actor.userId },
        });
    await this.resolver.invalidate(organizationId);
    if (before) await this.audit.updated(MODULE, 'UserPermission', before, after, organizationId);
    else await this.audit.created(MODULE, 'UserPermission', after, organizationId);
    this.events.publish(
      'user.permission_overridden',
      organizationId,
      { userId, email: member.user.email, permission: dto.permission, effect: dto.effect },
      { target: { type: 'user', id: userId } },
    );
    return this.effective(organizationId, userId);
  }

  async removeOverride(organizationId: string, userId: string, permission: string, actor: Actor) {
    const member = await this.requireMember(organizationId, userId);
    this.catalog.assertCanManage(actor, member.role as Role);
    const row = await this.prisma.userPermission.findFirst({ where: { organizationId, userId, permission } });
    if (!row) throw new NotFoundException({ message: 'No override for this permission', code: 'OVERRIDE_NOT_FOUND' });
    // Removing a DENY gives the permission back: same rule as granting it.
    if (row.effect === 'DENY') this.catalog.assertCanGrant(actor, [permission]);
    await this.prisma.userPermission.delete({ where: { id: row.id } });
    await this.resolver.invalidate(organizationId);
    await this.audit.deleted(MODULE, 'UserPermission', row, organizationId);
    this.events.publish(
      'user.permission_override_removed',
      organizationId,
      { userId, email: member.user.email, permission, effect: row.effect },
      { target: { type: 'user', id: userId } },
    );
    return this.effective(organizationId, userId);
  }

  // ── Roles × permissions matrix ────────────────────────────────────────────

  async matrix(organizationId: string) {
    const [entries, custom] = await Promise.all([
      this.catalog.entries(organizationId),
      this.prisma.role.findMany({ where: { organizationId }, orderBy: { name: 'asc' } }),
    ]);
    return {
      groups: groupEntries(entries),
      roles: [
        ...SYSTEM_ROLES.map((r) => ({
          id: r,
          key: r,
          name: ROLE_LABELS[r].name,
          description: ROLE_LABELS[r].description,
          color: null as string | null,
          system: true,
          editable: false,
          permissions: entries.filter((e) => ROLE_PERMISSIONS[r].has(e.key as never)).map((e) => e.key),
        })),
        ...custom.map((r) => ({
          id: r.id,
          key: r.key,
          name: r.name,
          description: r.description ?? null,
          color: r.color as string | null,
          system: false,
          editable: true,
          permissions: r.permissions,
        })),
      ],
    };
  }

  /** Applies cell changes to custom roles (system roles are read-only), then returns the matrix. */
  async updateMatrix(organizationId: string, changes: MatrixChangeDto[], actor: Actor) {
    const roleIds = [...new Set(changes.map((c) => c.roleId))];
    const roles = await this.prisma.role.findMany({ where: { organizationId, id: { in: roleIds } } });
    const missing = roleIds.filter((id) => !roles.some((r) => r.id === id));
    if (missing.length) {
      throw new BadRequestException({ message: 'Only custom roles of this organization can be edited', code: 'ROLE_NOT_FOUND', details: { roleIds: missing } });
    }
    await this.catalog.assertKnown(organizationId, changes.filter((c) => c.granted).map((c) => c.permission));
    this.catalog.assertCanGrant(actor, changes.filter((c) => c.granted).map((c) => c.permission));

    const updates = roles
      .map((role) => {
        const next = new Set(role.permissions);
        for (const c of changes.filter((x) => x.roleId === role.id)) {
          if (c.granted) next.add(c.permission);
          else next.delete(c.permission);
        }
        const permissions = [...next].sort();
        return { role, permissions, changed: permissions.join() !== [...role.permissions].sort().join() };
      })
      .filter((u) => u.changed);

    if (updates.length) {
      const after = await this.prisma.$transaction(
        updates.map((u) => this.prisma.role.update({ where: { id: u.role.id }, data: { permissions: u.permissions } })),
      );
      await this.resolver.invalidate(organizationId);
      for (const [i, u] of updates.entries()) {
        await this.audit.updated('roles', 'Role', u.role, after[i]!, organizationId);
        this.events.publish('role.updated', organizationId, { id: u.role.id, name: u.role.name }, { target: { type: 'role', id: u.role.id } });
      }
    }
    return this.matrix(organizationId);
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  private async requireCustom(organizationId: string, id: string): Promise<PermissionRow> {
    const p = await this.prisma.permission.findFirst({ where: { id, organizationId } });
    if (!p) throw new NotFoundException({ message: 'Permission not found', code: 'PERMISSION_NOT_FOUND' });
    return p;
  }

  private async requireMember(organizationId: string, userId: string) {
    const m = await this.prisma.membership.findFirst({
      where: { organizationId, userId, status: { not: 'DEACTIVATED' } },
      include: { user: { select: USER_SUMMARY_SELECT } },
    });
    if (!m) throw new NotFoundException({ message: 'Member not found', code: 'MEMBER_NOT_FOUND' });
    return m;
  }

  private assertRestrictable(role: Role) {
    if (role === 'OWNER') {
      throw new BadRequestException({ message: "The owner's permissions can't be overridden", code: 'OWNER_NOT_RESTRICTABLE' });
    }
  }
}

