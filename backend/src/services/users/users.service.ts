import { BadRequestException, ForbiddenException, NotFoundException } from '#app/utils/http-exceptions.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { paginated } from '#app/dto/common/pagination.js';
import { toCsv } from '#app/utils/csv.js';
import { PermissionResolver } from '#app/services/rbac/permission-resolver.service.js';
import { ROLE_LABELS, type Role } from '#app/constants/rbac.js';
import { PasswordResetService } from '#app/services/auth/password-reset.service.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { toUserSummary } from '#app/models/user-summary.js';
import type { ExportUsersQueryDto, ListUsersQueryDto, UpdateUserDto } from '#app/dto/users/users.dto.js';
import { assertCanGrant, assertCanManage, assertNotSelf, lastOwner, type Actor } from '#app/utils/users/member-policy.js';
import { assertEverySector, assertInSector, currentSector } from '#app/utils/sector-scope.js';
import { UsersRepository, type MemberRow } from '#app/repositories/users/users.repository.js';
import { joinName, memberAudit, toMemberView, type MemberView } from '#app/helpers/users/users.view.js';

const MODULE = 'users';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface BulkResult {
  userId: string;
  ok: boolean;
  code?: string;
  message?: string;
}

/**
 * Members of an organization: directory, profile edits, base-role and custom-role changes,
 * org-chart placement, deactivation and removal. Enforces the role hierarchy (nobody manages or
 * grants above their own rank) and never leaves an organization without an active owner.
 */
export class UsersService {
  constructor(
    private readonly repo: UsersRepository,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
    private readonly permissions: PermissionResolver,
    private readonly passwordReset: PasswordResetService,
  ) {}

  // ── Reads ────────────────────────────────────────────────────────────────

  async list(organizationId: string, q: ListUsersQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    const extras = await this.repo.extras(organizationId, rows.map((r) => r.userId));
    return paginated(rows.map((r) => toMemberView(r, extras)), total, q);
  }

  async view(organizationId: string, userId: string): Promise<MemberView> {
    const row = await this.require(organizationId, userId);
    return toMemberView(row, await this.repo.extras(organizationId, [userId]));
  }

  async get(organizationId: string, userId: string) {
    const row = await this.require(organizationId, userId);
    const [extras, overrides, workspaces, invitation, effective] = await Promise.all([
      this.repo.extras(organizationId, [userId]),
      this.repo.permissionOverrides(organizationId, userId),
      this.repo.workspaceMemberships(organizationId, userId),
      row.status === 'INVITED' ? this.repo.pendingInvitation(row.id) : Promise.resolve(null),
      row.status === 'ACTIVE' ? this.permissions.forMember(organizationId, userId, row.role) : Promise.resolve(new Set<string>()),
    ]);
    const inviter = invitation?.invitedById
      ? await this.repo.userContact(invitation.invitedById)
      : null;
    return {
      ...toMemberView(row, extras),
      permissionOverrides: {
        allow: overrides.filter((o) => o.effect === 'ALLOW').map((o) => o.permission),
        deny: overrides.filter((o) => o.effect === 'DENY').map((o) => o.permission),
      },
      effectivePermissions: [...effective].sort(),
      workspaces: workspaces.map((w) => ({ ...w.workspace, role: w.role })),
      invitation: invitation
        ? {
            id: invitation.id,
            createdAt: invitation.createdAt,
            expiresAt: invitation.expiresAt,
            expired: invitation.expiresAt <= new Date(),
            invitedBy: inviter,
          }
        : null,
    };
  }

  async exportCsv(organizationId: string, q: ExportUsersQueryDto): Promise<string> {
    const rows = await this.repo.findAll(organizationId, q);
    const extras = await this.repo.extras(organizationId, rows.map((r) => r.userId));
    const views = rows.map((r) => toMemberView(r, extras));
    return toCsv(views, [
      { header: 'First name', value: (v) => v.firstName },
      { header: 'Last name', value: (v) => v.lastName },
      { header: 'Name', value: (v) => v.name },
      { header: 'Email', value: (v) => v.email },
      { header: 'Phone', value: (v) => v.phone },
      { header: 'Job title', value: (v) => v.jobTitle },
      { header: 'Role', value: (v) => v.roleName },
      { header: 'Custom roles', value: (v) => v.customRoles.map((r) => r.name) },
      { header: 'Department', value: (v) => v.department?.name },
      { header: 'Teams', value: (v) => v.teams.map((t) => t.name) },
      { header: 'Status', value: (v) => v.status },
      { header: 'Last login', value: (v) => v.lastLoginAt },
      { header: 'Joined', value: (v) => v.joinedAt },
      { header: 'Added', value: (v) => v.createdAt },
    ]);
  }

  // ── Writes ───────────────────────────────────────────────────────────────

  async update(organizationId: string, actor: Actor, userId: string, dto: UpdateUserDto): Promise<MemberView> {
    const before = await this.view(organizationId, userId);
    if (actor.userId !== userId) assertCanManage(actor, before.role);
    if (dto.departmentId !== undefined && dto.departmentId !== (before.department?.id ?? null)) assertEverySector('move people between departments');
    if (dto.departmentId) await this.assertBelongs('department', organizationId, [dto.departmentId]);

    const firstName = dto.firstName ?? before.firstName;
    const lastName = dto.lastName ?? before.lastName;
    const nameChanged = dto.firstName !== undefined || dto.lastName !== undefined;
    await this.repo.updateProfile(
      userId,
      before.membershipId,
      {
        ...(dto.firstName !== undefined ? { firstName: dto.firstName } : {}),
        ...(dto.lastName !== undefined ? { lastName: dto.lastName } : {}),
        ...(nameChanged ? { name: joinName(firstName, lastName) || before.name } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone } : {}),
      },
      {
        ...(dto.jobTitle !== undefined ? { jobTitle: dto.jobTitle } : {}),
        ...(dto.departmentId !== undefined ? { departmentId: dto.departmentId } : {}),
      },
    );
    const after = await this.view(organizationId, userId);
    await this.audit.updated(MODULE, 'Membership', memberAudit(before), memberAudit(after), organizationId);
    this.publish('user.updated', organizationId, after);
    return after;
  }

  async changeRole(organizationId: string, actor: Actor, userId: string, role: Role): Promise<MemberView> {
    const before = await this.view(organizationId, userId);
    if (before.role === role) return before;
    assertCanManage(actor, before.role);
    assertCanGrant(actor, role);
    if (before.role === 'OWNER' && before.status === 'ACTIVE' && (await this.repo.countActiveOwners(organizationId)) <= 1) {
      throw lastOwner('change their role');
    }
    await this.repo.updateMembership(before.membershipId, { role });
    // Pending invitations carry the role too.
    await this.repo.setPendingInvitationsRole(before.membershipId, role);
    await this.permissions.invalidate(organizationId);
    const after = await this.view(organizationId, userId);
    await this.audit.updated(MODULE, 'Membership', memberAudit(before), memberAudit(after), organizationId);
    this.publish('user.role_changed', organizationId, after, { previousRole: before.role });
    return after;
  }

  async setCustomRoles(organizationId: string, actor: Actor, userId: string, roleIds: string[]): Promise<MemberView> {
    const before = await this.view(organizationId, userId);
    assertCanManage(actor, before.role);
    await this.assertBelongs('role', organizationId, roleIds);
    await this.assertCanHandOut(organizationId, actor, roleIds, before.customRoles.map((r) => r.id));
    await this.repo.setCustomRoles(organizationId, userId, roleIds, actor.userId);
    await this.permissions.invalidate(organizationId);
    const after = await this.view(organizationId, userId);
    await this.audit.updated(MODULE, 'Membership', memberAudit(before), memberAudit(after), organizationId);
    this.publish('user.role_changed', organizationId, after, { customRoles: after.customRoles.map((r) => r.name) });
    return after;
  }

  async setTeams(organizationId: string, actor: Actor, userId: string, teamIds: string[]): Promise<MemberView> {
    const before = await this.view(organizationId, userId);
    if (actor.userId !== userId) assertCanManage(actor, before.role);
    await this.assertBelongs('team', organizationId, teamIds);
    if (!currentSector().all) {
      // A team opens its department's agents, voices and knowledge: only hand out your own.
      const current = before.teams.map((t) => t.id);
      const changed = [...teamIds.filter((t) => !current.includes(t)), ...current.filter((t) => !teamIds.includes(t))];
      for (const departmentId of await this.repo.teamDepartments(organizationId, changed)) if (departmentId) assertInSector(departmentId);
    }
    await this.repo.setTeams(organizationId, userId, teamIds, actor.userId);
    const after = await this.view(organizationId, userId);
    await this.audit.updated(MODULE, 'Membership', memberAudit(before), memberAudit(after), organizationId);
    this.publish('user.updated', organizationId, after, { section: 'teams' });
    return after;
  }

  async deactivate(organizationId: string, actor: Actor, userId: string): Promise<MemberView> {
    const before = await this.view(organizationId, userId);
    assertNotSelf(actor, userId, 'deactivate');
    assertCanManage(actor, before.role);
    if (before.status === 'DEACTIVATED') return before;
    if (before.status === 'INVITED') {
      throw new BadRequestException({ message: 'Revoke the pending invitation instead', code: 'INVITATION_PENDING' });
    }
    if (before.role === 'OWNER' && (await this.repo.countActiveOwners(organizationId)) <= 1) throw lastOwner('deactivate them');
    await this.repo.updateMembership(before.membershipId, { status: 'DEACTIVATED', deactivatedAt: new Date() });
    const after = await this.view(organizationId, userId);
    await this.audit.updated(MODULE, 'Membership', memberAudit(before), memberAudit(after), organizationId);
    this.publish('user.deactivated', organizationId, after);
    return after;
  }

  async reactivate(organizationId: string, actor: Actor, userId: string): Promise<MemberView> {
    const before = await this.view(organizationId, userId);
    assertCanManage(actor, before.role);
    if (before.status !== 'DEACTIVATED') return before;
    await this.repo.updateMembership(before.membershipId, { status: 'ACTIVE', deactivatedAt: null });
    const after = await this.view(organizationId, userId);
    await this.audit.updated(MODULE, 'Membership', memberAudit(before), memberAudit(after), organizationId);
    this.publish('user.reactivated', organizationId, after);
    return after;
  }

  /** Applies `deactivate` to each id; one failure doesn't stop the rest. */
  async bulkDeactivate(organizationId: string, actor: Actor, userIds: string[]): Promise<{ results: BulkResult[] }> {
    const results: BulkResult[] = [];
    for (const userId of userIds) {
      try {
        await this.deactivate(organizationId, actor, userId);
        results.push({ userId, ok: true });
      } catch (err) {
        const body = (err as { response?: { code?: string; message?: string } }).response;
        results.push({ userId, ok: false, code: body?.code ?? 'ERROR', message: body?.message ?? (err as Error).message });
      }
    }
    return { results };
  }

  async remove(organizationId: string, actor: Actor, userId: string): Promise<{ success: true }> {
    const before = await this.view(organizationId, userId);
    assertNotSelf(actor, userId, 'remove');
    assertCanManage(actor, before.role);
    if (before.role === 'OWNER' && before.status === 'ACTIVE' && (await this.repo.countActiveOwners(organizationId)) <= 1) {
      throw lastOwner('remove them');
    }
    // Department / team leadership is released (the person is no longer in the organization).
    await this.repo.releaseLeadership(organizationId, userId);
    await this.repo.removeMember(organizationId, before.membershipId, userId);
    await this.repo.deletePlaceholderUser(userId);
    await this.permissions.invalidate(organizationId);
    await this.audit.deleted(MODULE, 'Membership', memberAudit(before), organizationId);
    this.publish('user.removed', organizationId, before);
    return { success: true };
  }

  /** Emails the person a password-reset link (the standard, single-use reset flow). */
  async sendPasswordReset(organizationId: string, actor: Actor, userId: string): Promise<{ success: true; message: string }> {
    const member = await this.view(organizationId, userId);
    assertCanManage(actor, member.role);
    if (member.status !== 'ACTIVE') {
      throw new BadRequestException({ message: 'Only active members can be sent a password reset', code: 'MEMBER_NOT_ACTIVE' });
    }
    await this.passwordReset.request(member.email);
    await this.audit.record('UPDATE', {
      module: MODULE,
      entityType: 'User',
      entityId: userId,
      before: { passwordResetRequested: false },
      after: { id: userId, passwordResetRequested: true },
      organizationId,
    });
    this.publish('user.password_reset_sent', organizationId, member);
    return { success: true, message: `A password reset link was sent to ${member.email}` };
  }

  /** Lightweight people lookup for pickers in every module (active members only, max 50). */
  async lookup(organizationId: string, search?: string, ids?: string) {
    const idList = (ids ?? '').split(',').map((s) => s.trim()).filter((s) => UUID.test(s)).slice(0, 100);
    const q = search?.trim().slice(0, 100);
    const memberships = await this.repo.lookupActive(organizationId, { search: q, ids: idList }, idList.length ? 100 : 50);
    return { users: memberships.map((m) => toUserSummary(m.user)!) };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────

  async require(organizationId: string, userId: string): Promise<MemberRow> {
    const row = await this.repo.findByUser(organizationId, userId);
    if (!row) throw new NotFoundException({ message: 'User not found in this organization', code: 'USER_NOT_FOUND' });
    return row;
  }

  async assertBelongs(model: 'team' | 'role' | 'department', organizationId: string, ids: string[]): Promise<void> {
    const missing = await this.repo.missingIds(model, organizationId, ids);
    if (missing.length) {
      const code = { team: 'TEAM_NOT_FOUND', role: 'ROLE_NOT_FOUND', department: 'DEPARTMENT_NOT_FOUND' }[model];
      throw new BadRequestException({ message: `Unknown ${model} for this organization`, code, details: { ids: missing } });
    }
  }

  /**
   * Custom roles may grant anything, so only owners hand out roles freely; everyone else may only
   * assign roles whose permissions they hold themselves (already-assigned roles may stay).
   */
  async assertCanHandOut(organizationId: string, actor: Actor, roleIds: string[], alreadyAssigned: string[] = []): Promise<void> {
    if (actor.role === 'OWNER') return;
    const added = roleIds.filter((id) => !alreadyAssigned.includes(id));
    if (added.length === 0) return;
    const roles = await this.repo.rolesByIds(organizationId, added);
    for (const r of roles) {
      const beyond = r.permissions.filter((p) => !actor.permissions.has(p));
      if (beyond.length) {
        throw new ForbiddenException({
          message: `You can't assign "${r.name}": it grants permissions you don't have`,
          code: 'ROLE_HIERARCHY',
          details: { roleId: r.id, permissions: beyond },
        });
      }
    }
  }

  publish(type: string, organizationId: string, v: MemberView, extra: Record<string, unknown> = {}) {
    this.events.publish(
      type,
      organizationId,
      { userId: v.id, email: v.email, name: v.name, role: v.role, roleName: ROLE_LABELS[v.role].name, ...extra },
      { target: { type: 'user', id: v.id } },
    );
  }
}
