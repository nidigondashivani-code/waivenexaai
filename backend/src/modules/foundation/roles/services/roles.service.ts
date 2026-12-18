import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DomainEventsService } from '#common/services/events/domain-events.service.js';
import { paginated } from '#common/controllers/http/pagination.js';
import { PermissionResolver } from '#common/services/rbac/permission-resolver.service.js';
import { ROLE_LABELS, ROLE_RANK, SYSTEM_ROLES, permissionsFor, type Role as SystemRole } from '#common/services/rbac/rbac.js';
import { MemberDirectoryService } from '#shared/services/member-directory.service.js';
import { isUniqueViolation } from '#prisma/prisma-errors.js';
import { AuditService } from '#modules/foundation/audit/services/audit.service.js';
import type { Actor } from '#modules/foundation/permissions/controllers/decorators/actor.js';
import { PermissionCatalogService } from '#modules/foundation/permissions/services/permission-catalog.service.js';
import { toUserSummary, type UserSummary } from '#shared/models/entities/user-summary.js';
import { ROLE_KEY_PATTERN, type CreateRoleDto, type RoleMembersQueryDto, type UpdateRoleDto } from '../models/dto/role.dto.js';
import { RolesRepository, type RoleRow } from '../models/repositories/roles.repository.js';

const MODULE = 'roles';

/** Keys a custom role can never take (they read as system roles). */
const RESERVED_KEYS = new Set([...SYSTEM_ROLES.map((r) => r.toLowerCase()), 'employee', 'organization-admin', 'super-admin', 'system']);

export function toRoleView(r: RoleRow) {
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description ?? null,
    color: r.color,
    permissions: [...r.permissions].sort(),
    memberCount: r._count.assignments,
    system: false as const,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}
export type RoleView = ReturnType<typeof toRoleView>;

function toMemberView(row: { user: UserSummary; assignedAt: Date; membership: { id: string; role: string; status: string; jobTitle: string | null } | null }) {
  return {
    ...toUserSummary(row.user)!,
    membershipId: row.membership?.id ?? null,
    role: row.membership?.role ?? null,
    status: row.membership?.status ?? null,
    jobTitle: row.membership?.jobTitle ?? null,
    assignedAt: row.assignedAt,
  };
}

/** "Support Lead (EU)" → "support-lead-eu" */
function slugify(name: string): string {
  let s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (!/^[a-z]/.test(s)) s = `role-${s}`.replace(/-+$/, '');
  return s.slice(0, 44).replace(/-+$/, '') || 'role';
}

/**
 * Roles: the five system roles (read-only, defined in rbac.ts) and the organization's custom roles —
 * named permission bundles assigned to members on top of their base role. Every grant passes the
 * catalog check (known keys) and the escalation guard (you can only grant what you hold).
 */
@Injectable()
export class RolesService {
  constructor(
    private readonly repo: RolesRepository,
    private readonly memberDirectory: MemberDirectoryService,
    private readonly catalog: PermissionCatalogService,
    private readonly resolver: PermissionResolver,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string) {
    const [counts, custom] = await Promise.all([this.repo.systemRoleCounts(organizationId), this.repo.findAll(organizationId)]);
    return {
      system: SYSTEM_ROLES.map((r) => this.systemRoleView(r, counts.get(r) ?? 0)),
      custom: custom.map(toRoleView),
    };
  }

  async getSystem(organizationId: string, key: string) {
    const role = this.requireSystemKey(key);
    const counts = await this.repo.systemRoleCounts(organizationId);
    return this.systemRoleView(role, counts.get(role) ?? 0);
  }

  async get(organizationId: string, id: string): Promise<RoleView> {
    return toRoleView(await this.require(organizationId, id));
  }

  async members(organizationId: string, id: string, q: RoleMembersQueryDto) {
    await this.require(organizationId, id);
    const { rows, total } = await this.repo.customRoleMembers(organizationId, id, q);
    return paginated(rows.map(toMemberView), total, q);
  }

  async systemMembers(organizationId: string, key: string, q: RoleMembersQueryDto) {
    const role = this.requireSystemKey(key);
    const { rows, total } = await this.repo.systemRoleMembers(organizationId, role, q);
    return paginated(rows.map(toMemberView), total, q);
  }

  async create(organizationId: string, dto: CreateRoleDto, actor: Actor): Promise<RoleView> {
    const permissions = [...new Set(dto.permissions ?? [])].sort();
    await this.catalog.assertKnown(organizationId, permissions);
    this.catalog.assertCanGrant(actor, permissions);
    await this.assertNameFree(organizationId, dto.name);
    const key = dto.key ? this.checkKey(dto.key) : await this.freeKey(organizationId, slugify(dto.name));

    let row: RoleRow;
    try {
      row = await this.repo.create(organizationId, {
        key,
        name: dto.name,
        description: dto.description ?? null,
        ...(dto.color ? { color: dto.color.toUpperCase() } : {}),
        permissions,
        createdById: actor.userId,
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw roleExists(`A role with the key "${key}" already exists`, 'key');
      throw err;
    }
    await this.audit.created(MODULE, 'Role', row, organizationId);
    this.events.publish('role.created', organizationId, { id: row.id, key: row.key, name: row.name }, { target: { type: 'role', id: row.id } });
    return toRoleView(row);
  }

  async update(organizationId: string, id: string, dto: UpdateRoleDto, actor: Actor): Promise<RoleView> {
    const before = await this.require(organizationId, id);
    if (dto.key !== undefined && dto.key !== before.key) {
      throw new ConflictException({ message: "A role's key can't be changed", code: 'ROLE_KEY_IMMUTABLE', details: { field: 'key' } });
    }
    let permissions: string[] | undefined;
    if (dto.permissions !== undefined) {
      permissions = [...new Set(dto.permissions)].sort();
      const added = permissions.filter((p) => !before.permissions.includes(p));
      await this.catalog.assertKnown(organizationId, added);
      this.catalog.assertCanGrant(actor, added);
    }
    if (dto.name !== undefined && dto.name.toLowerCase() !== before.name.toLowerCase()) await this.assertNameFree(organizationId, dto.name);

    const after = await this.repo.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.color !== undefined ? { color: dto.color.toUpperCase() } : {}),
      ...(permissions !== undefined ? { permissions } : {}),
    });
    if (permissions !== undefined) await this.resolver.invalidate(organizationId);
    await this.audit.updated(MODULE, 'Role', before, after, organizationId);
    this.events.publish('role.updated', organizationId, { id, key: after.key, name: after.name }, { target: { type: 'role', id } });
    return toRoleView(after);
  }

  async duplicate(organizationId: string, id: string, name: string | undefined, actor: Actor): Promise<RoleView> {
    const source = await this.require(organizationId, id);
    const roles = await this.repo.findAll(organizationId);
    let copyName = name;
    if (!copyName) {
      const taken = new Set(roles.map((r) => r.name.toLowerCase()));
      const base = `${source.name} (copy)`.slice(0, 60);
      copyName = base;
      for (let i = 2; taken.has(copyName.toLowerCase()); i++) copyName = `${source.name.slice(0, 50)} (copy ${i})`;
    }
    return this.create(
      organizationId,
      { name: copyName, description: source.description, color: source.color, permissions: source.permissions },
      actor,
    );
  }

  async remove(organizationId: string, id: string) {
    const role = await this.require(organizationId, id);
    await this.repo.delete(id); // assignments cascade
    await this.resolver.invalidate(organizationId);
    await this.audit.deleted(MODULE, 'Role', role, organizationId);
    this.events.publish('role.deleted', organizationId, { id, key: role.key, name: role.name, members: role._count.assignments }, {
      target: { type: 'role', id },
    });
    return { success: true };
  }

  /** Assigns the role to members (already-assigned members are skipped). */
  async assign(organizationId: string, id: string, userIds: string[], actor: Actor) {
    const role = await this.require(organizationId, id);
    await this.memberDirectory.assertActiveMembers(organizationId, userIds);
    this.catalog.assertCanGrant(actor, role.permissions);
    const memberships = await this.repo.membershipsOf(organizationId, userIds);
    for (const m of memberships.values()) this.catalog.assertCanManage(actor, m.role as SystemRole);

    const already = new Set(await this.repo.assignedUserIds(id, userIds));
    const toAssign = userIds.filter((u) => !already.has(u));
    if (toAssign.length) {
      await this.repo.assign(organizationId, id, toAssign, actor.userId);
      await this.resolver.invalidate(organizationId);
      const users = await this.repo.userEmails(toAssign);
      for (const u of users) {
        const assignment = (await this.repo.findAssignment(organizationId, id, u.id))!;
        await this.audit.created(MODULE, 'UserRole', { id: assignment.id, userId: u.id, roleId: id, role: role.name }, organizationId);
        this.events.publish('role.assigned', organizationId, { roleId: id, name: role.name, userId: u.id, email: u.email }, {
          target: { type: 'user', id: u.id },
        });
      }
    }
    return { assigned: toAssign.length, skipped: userIds.length - toAssign.length, role: toRoleView((await this.repo.findById(organizationId, id))!) };
  }

  async unassign(organizationId: string, id: string, userId: string, actor: Actor) {
    const role = await this.require(organizationId, id);
    const assignment = await this.repo.findAssignment(organizationId, id, userId);
    if (!assignment) throw new NotFoundException({ message: "This person doesn't have the role", code: 'ROLE_ASSIGNMENT_NOT_FOUND' });
    const membership = (await this.repo.membershipsOf(organizationId, [userId])).get(userId);
    if (membership) this.catalog.assertCanManage(actor, membership.role as SystemRole);
    await this.repo.deleteAssignment(assignment.id);
    await this.resolver.invalidate(organizationId);
    await this.audit.deleted(MODULE, 'UserRole', { id: assignment.id, userId, roleId: id, role: role.name }, organizationId);
    this.events.publish('role.unassigned', organizationId, { roleId: id, name: role.name, userId, email: assignment.user.email }, {
      target: { type: 'user', id: userId },
    });
    return { success: true };
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  private systemRoleView(role: SystemRole, memberCount: number) {
    return {
      id: role,
      key: role,
      name: ROLE_LABELS[role].name,
      description: ROLE_LABELS[role].description,
      rank: ROLE_RANK[role],
      permissions: permissionsFor(role),
      memberCount,
      system: true as const,
    };
  }

  private requireSystemKey(key: string): SystemRole {
    const role = key.toUpperCase() as SystemRole;
    if (!SYSTEM_ROLES.includes(role)) throw new NotFoundException({ message: 'Role not found', code: 'ROLE_NOT_FOUND' });
    return role;
  }

  private async require(organizationId: string, id: string): Promise<RoleRow> {
    const role = await this.repo.findById(organizationId, id);
    if (!role) throw new NotFoundException({ message: 'Role not found', code: 'ROLE_NOT_FOUND' });
    return role;
  }

  private async assertNameFree(organizationId: string, name: string) {
    const lower = name.toLowerCase();
    if (SYSTEM_ROLES.some((r) => ROLE_LABELS[r].name.toLowerCase() === lower)) {
      throw roleExists(`"${name}" is a system role name`, 'name');
    }
    const roles = await this.repo.findAll(organizationId);
    if (roles.some((r) => r.name.toLowerCase() === lower)) throw roleExists(`A role named "${name}" already exists`, 'name');
  }

  private checkKey(key: string): string {
    if (RESERVED_KEYS.has(key)) {
      throw new ConflictException({ message: `"${key}" is reserved for system roles`, code: 'ROLE_KEY_RESERVED', details: { field: 'key' } });
    }
    return key;
  }

  /** First free key: base, base-2, base-3… (skipping reserved keys). */
  private async freeKey(organizationId: string, base: string): Promise<string> {
    const taken = new Set([...(await this.repo.keys(organizationId)), ...RESERVED_KEYS]);
    if (!taken.has(base) && ROLE_KEY_PATTERN.test(base)) return base;
    for (let i = 2; ; i++) {
      const candidate = `${base}-${i}`;
      if (!taken.has(candidate) && ROLE_KEY_PATTERN.test(candidate)) return candidate;
    }
  }
}

function roleExists(message: string, field: string) {
  return new ConflictException({ message, code: 'ROLE_EXISTS', details: { field } });
}
