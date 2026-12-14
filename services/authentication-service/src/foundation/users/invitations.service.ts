import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service.js';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { PermissionResolver } from '../../common/rbac/permission-resolver.service.js';
import { ROLE_LABELS, SYSTEM_ROLES, type Role } from '../../common/rbac/rbac.js';
import { generateOpaqueToken, hashPassword, sha256 } from '../../common/security/crypto.js';
import { checkPasswordPolicy } from '../../common/password/password-policy.js';
import type { RequestMeta } from '../../common/http/request-meta.js';
import { MailService } from '../../mail/mail.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isUniqueViolation } from '../../prisma/prisma-errors.js';
import { AuthService } from '../../auth/auth.service.js';
import { PasswordResetService } from '../../auth/password-reset.service.js';
import type { IssuedAuth } from '../../auth/auth.types.js';
import type { Invitation, Membership, User } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { parseCsvObjects } from './csv-parse.js';
import type { CreateUserDto, InviteUserDto } from './dto/users.dto.js';
import { assertCanGrant, assertCanManage, roleName, type Actor } from './member-policy.js';
import { UsersRepository, isPlaceholder } from './users.repository.js';
import { UsersService } from './users.service.js';
import { joinName, memberAudit, splitName, type MemberView } from './users.view.js';

const MODULE = 'users';
export const INVITATION_TTL_DAYS = 7;
const IMPORT_MAX_ROWS = 500;

export interface ImportRowResult {
  row: number;
  email: string | null;
  status: 'invited' | 'skipped' | 'failed';
  code?: string;
  message?: string;
  userId?: string;
}

type InvitationWithOrg = Invitation & { organization: { id: string; name: string; slug: string }; membership: Membership & { user: User } };

/**
 * Bringing people into an organization: admin-created accounts, email invitations (7-day single-use
 * links, only the SHA-256 of the token is stored), resend / revoke, CSV import and the public
 * accept flow (signed-in account, or a new account created from the invitation).
 */
@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly repo: UsersRepository,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
    private readonly permissions: PermissionResolver,
    private readonly mail: MailService,
    private readonly config: AppConfigService,
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
  ) {}

  // ── Admin side ───────────────────────────────────────────────────────────

  async invite(organizationId: string, actor: Actor, dto: InviteUserDto): Promise<MemberView> {
    const role = dto.role ?? 'MEMBER';
    assertCanGrant(actor, role);
    await this.assertPlacement(organizationId, actor, dto);
    await this.assertEmailDomainAllowed(organizationId, dto.email);

    let user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (user) await this.assertNotMember(organizationId, user.id);
    if (!user) {
      const name = joinName(dto.firstName, dto.lastName) || dto.email.split('@')[0]!;
      try {
        user = await this.prisma.user.create({
          data: { email: dto.email, name, firstName: dto.firstName ?? null, lastName: dto.lastName ?? null },
        });
      } catch (err) {
        if (isUniqueViolation(err)) throw new ConflictException({ message: 'Please try again', code: 'CONCURRENT_INVITE' });
        throw err;
      }
    }

    const membership = await this.createMembership(organizationId, user.id, actor, { ...dto, role }, 'INVITED');
    await this.applyPlacement(organizationId, user.id, actor, dto);
    await this.issueInvitation(organizationId, membership.id, user.email, role, actor, dto.message);

    const view = await this.users.view(organizationId, user.id);
    await this.audit.created(MODULE, 'Membership', memberAudit(view), organizationId);
    this.users.publish('user.invited', organizationId, view);
    return view;
  }

  /** Creates the account (or reuses an existing one) and adds it to the organization as ACTIVE. */
  async create(organizationId: string, actor: Actor, dto: CreateUserDto): Promise<MemberView> {
    const role = dto.role ?? 'MEMBER';
    assertCanGrant(actor, role);
    await this.assertPlacement(organizationId, actor, dto);
    await this.assertEmailDomainAllowed(organizationId, dto.email);

    let user = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (user) await this.assertNotMember(organizationId, user.id);
    let createdAccount = false;
    const now = new Date();
    const profile = {
      name: joinName(dto.firstName, dto.lastName),
      firstName: dto.firstName,
      lastName: dto.lastName,
      phone: dto.phone ?? null,
      ...(dto.password
        ? { passwordHash: await hashPassword(dto.password), passwordChangedAt: now, emailVerifiedAt: now }
        : {}),
    };
    if (!user) {
      try {
        user = await this.prisma.user.create({ data: { email: dto.email, ...profile } });
      } catch (err) {
        if (isUniqueViolation(err)) throw new ConflictException({ message: 'Please try again', code: 'CONCURRENT_INVITE' });
        throw err;
      }
      createdAccount = true;
    } else if (isPlaceholder(user)) {
      // Invited elsewhere but never set up: the admin's details complete the account.
      user = await this.prisma.user.update({ where: { id: user.id }, data: profile });
      createdAccount = true;
    } else if (dto.password) {
      throw new ConflictException({
        message: 'This person already has an account; they keep their own password',
        code: 'ACCOUNT_EXISTS',
        details: { field: 'password' },
      });
    }

    await this.createMembership(organizationId, user.id, actor, { ...dto, role }, 'ACTIVE');
    await this.applyPlacement(organizationId, user.id, actor, dto);

    const org = await this.org(organizationId);
    if (createdAccount && !dto.password) {
      // They choose their own password through the standard single-use reset link.
      await this.passwordReset.request(user.email);
    }
    await this.safeSend({
      to: user.email,
      subject: `You've been added to ${org.name} on WaveNexa AI`,
      text: [
        `Hi ${user.name},`,
        '',
        `You now have access to ${org.name} as ${roleName(role)}.`,
        createdAccount && !dto.password
          ? 'We sent you a separate email with a link to choose your password.'
          : 'Sign in with your WaveNexa AI account to get started.',
        '',
        `${this.config.frontendUrl}/login`,
      ].join('\n'),
      kind: 'member-added',
      actionUrl: `${this.config.frontendUrl}/login`,
    });

    const view = await this.users.view(organizationId, user.id);
    await this.audit.created(MODULE, 'Membership', memberAudit(view), organizationId);
    this.users.publish('user.created', organizationId, view, { newAccount: createdAccount });
    return view;
  }

  async resend(organizationId: string, actor: Actor, userId: string): Promise<{ success: true; expiresAt: Date }> {
    const member = await this.users.view(organizationId, userId);
    if (member.status !== 'INVITED') {
      throw new BadRequestException({ message: 'This person has already joined', code: 'NOT_INVITED' });
    }
    assertCanManage(actor, member.role);
    const invitation = await this.issueInvitation(organizationId, member.membershipId, member.email, member.role, actor);
    await this.audit.created(MODULE, 'Invitation', { id: invitation.id, email: member.email, role: member.role, expiresAt: invitation.expiresAt }, organizationId);
    this.users.publish('user.invited', organizationId, member, { resent: true });
    return { success: true, expiresAt: invitation.expiresAt };
  }

  /** Revokes the pending invitation and removes the not-yet-joined seat. */
  async revoke(organizationId: string, actor: Actor, userId: string): Promise<{ success: true }> {
    const member = await this.users.view(organizationId, userId);
    if (member.status !== 'INVITED') {
      throw new BadRequestException({ message: 'This person has already joined; remove them instead', code: 'NOT_INVITED' });
    }
    assertCanManage(actor, member.role);
    await this.prisma.invitation.updateMany({
      where: { membershipId: member.membershipId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await this.repo.removeMember(organizationId, member.membershipId, userId);
    await this.repo.deletePlaceholderUser(userId);
    await this.audit.deleted(MODULE, 'Membership', memberAudit(member), organizationId);
    this.users.publish('user.invitation_revoked', organizationId, member);
    return { success: true };
  }

  /**
   * Bulk invite from CSV. Columns (header names are case/space-insensitive): email (required),
   * first name, last name, name, role (OWNER…VIEWER or its label), department (name), job title.
   */
  async importCsv(organizationId: string, actor: Actor, csv: string): Promise<{ total: number; invited: number; skipped: number; failed: number; results: ImportRowResult[] }> {
    const { headers, records } = parseCsvObjects(csv);
    if (!headers.includes('email')) {
      throw new BadRequestException({ message: 'The CSV needs a header row with an "email" column', code: 'CSV_INVALID' });
    }
    if (records.length === 0) throw new BadRequestException({ message: 'The CSV has no rows', code: 'CSV_EMPTY' });
    if (records.length > IMPORT_MAX_ROWS) {
      throw new BadRequestException({ message: `Import at most ${IMPORT_MAX_ROWS} people at a time`, code: 'CSV_TOO_LARGE' });
    }
    const departments = await this.prisma.department.findMany({ where: { organizationId }, select: { id: true, name: true } });
    const deptByName = new Map(departments.map((d) => [d.name.trim().toLowerCase(), d.id]));
    const seen = new Set<string>();
    const results: ImportRowResult[] = [];

    for (const [i, r] of records.entries()) {
      const row = i + 2; // header is row 1
      const email = (r.email ?? '').trim().toLowerCase();
      const fail = (code: string, message: string) => results.push({ row, email: email || null, status: 'failed', code, message });
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        fail('INVALID_EMAIL', 'Not a valid email address');
        continue;
      }
      if (seen.has(email)) {
        results.push({ row, email, status: 'skipped', code: 'DUPLICATE_ROW', message: 'Duplicate of an earlier row' });
        continue;
      }
      seen.add(email);
      const role = parseRole(r.role);
      if (role === undefined) {
        fail('INVALID_ROLE', `Unknown role "${r.role}"`);
        continue;
      }
      let departmentId: string | undefined;
      if (r.department) {
        departmentId = deptByName.get(r.department.trim().toLowerCase());
        if (!departmentId) {
          fail('DEPARTMENT_NOT_FOUND', `No department named "${r.department}"`);
          continue;
        }
      }
      const named = r.name ? splitName(r.name) : null;
      const firstName = clip(r.firstname || named?.firstName, 60);
      const lastName = clip(r.lastname || named?.lastName || undefined, 60);
      try {
        const view = await this.invite(organizationId, actor, {
          email,
          role,
          firstName,
          lastName,
          departmentId,
          jobTitle: clip(r.jobtitle || r.title, 100) ?? null,
        });
        results.push({ row, email, status: 'invited', userId: view.id });
      } catch (err) {
        const body = err instanceof HttpException ? (err.getResponse() as { code?: string; message?: string | string[] }) : null;
        const code = body?.code ?? 'ERROR';
        const message = Array.isArray(body?.message) ? body.message.join('; ') : (body?.message ?? 'Could not invite');
        if (code === 'MEMBER_EXISTS' || code === 'ALREADY_INVITED') results.push({ row, email, status: 'skipped', code, message });
        else {
          if (!body) this.logger.error(`Import row ${row} failed: ${(err as Error).message}`);
          fail(code, message);
        }
      }
    }
    const count = (s: ImportRowResult['status']) => results.filter((x) => x.status === s).length;
    return { total: records.length, invited: count('invited'), skipped: count('skipped'), failed: count('failed'), results };
  }

  // ── Public side ──────────────────────────────────────────────────────────

  async preview(token: string) {
    const inv = await this.findUsable(token);
    const [branding, inviter] = await Promise.all([
      this.prisma.organizationBranding.findUnique({ where: { organizationId: inv.organizationId } }),
      inv.invitedById ? this.prisma.user.findUnique({ where: { id: inv.invitedById }, select: { name: true } }) : null,
    ]);
    const user = inv.membership.user;
    const oauth = await this.prisma.oAuthAccount.count({ where: { userId: user.id } });
    return {
      email: inv.email,
      role: inv.role,
      roleName: ROLE_LABELS[inv.role].name,
      organization: {
        id: inv.organization.id,
        name: inv.organization.name,
        slug: inv.organization.slug,
        logoUrl: branding?.logoUrl ?? null,
        primaryColor: branding?.primaryColor ?? null,
      },
      invitedBy: inviter ? { name: inviter.name } : null,
      expiresAt: inv.expiresAt,
      /** False → the invitee sets a name and password on the invitation page. */
      accountExists: !isPlaceholder(user) || oauth > 0,
    };
  }

  /** Signed-in user accepts an invitation addressed to their email. */
  async accept(userId: string, token: string) {
    const inv = await this.findUsable(token);
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.id !== inv.membership.userId || user.email !== inv.email) {
      throw new ForbiddenException({
        message: `This invitation was sent to ${inv.email}. Sign in with that account to accept it.`,
        code: 'INVITATION_EMAIL_MISMATCH',
      });
    }
    if (!user.emailVerifiedAt) {
      // Opening the emailed link proves ownership of the address.
      await this.prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
    }
    await this.activate(inv, user);
    return { success: true as const, organization: inv.organization };
  }

  /** New account from an invitation: sets the name and password, marks the email verified and signs in. */
  async acceptWithNewAccount(token: string, name: string, password: string, meta: RequestMeta): Promise<{ issued: IssuedAuth; organization: { id: string; name: string; slug: string } }> {
    const inv = await this.findUsable(token);
    const user = inv.membership.user;
    const oauth = await this.prisma.oAuthAccount.count({ where: { userId: user.id } });
    if (!isPlaceholder(user) || oauth > 0) {
      throw new ConflictException({
        message: 'An account already exists for this email. Sign in to accept the invitation.',
        code: 'ACCOUNT_EXISTS',
      });
    }
    const policy = checkPasswordPolicy(password, { email: user.email });
    if (!policy.valid) throw new BadRequestException({ message: policy.errors, code: 'WEAK_PASSWORD' });
    const now = new Date();
    const { firstName, lastName } = splitName(name);
    const updated = await this.prisma.user.update({
      where: { id: user.id },
      data: { name, firstName, lastName, passwordHash: await hashPassword(password), passwordChangedAt: now, emailVerifiedAt: now },
    });
    await this.activate(inv, updated);
    const issued = await this.auth.startSession(updated, meta, false, 'invitation');
    return { issued, organization: inv.organization };
  }

  // ── Internals ────────────────────────────────────────────────────────────

  private async activate(inv: InvitationWithOrg, user: User): Promise<void> {
    const now = new Date();
    const claimed = await this.prisma.invitation.updateMany({
      where: { id: inv.id, acceptedAt: null, revokedAt: null },
      data: { acceptedAt: now },
    });
    if (claimed.count !== 1) throw new GoneException({ message: 'This invitation has already been used', code: 'INVITATION_ACCEPTED' });
    await this.prisma.membership.update({ where: { id: inv.membershipId }, data: { status: 'ACTIVE', joinedAt: now } });
    await this.permissions.invalidate(inv.organizationId);
    const actor = { type: 'user' as const, id: user.id, label: user.email };
    await this.audit.record('UPDATE', {
      module: MODULE,
      entityType: 'Membership',
      entityId: inv.membershipId,
      before: { status: 'INVITED' },
      after: { id: inv.membershipId, status: 'ACTIVE', joinedAt: now },
      organizationId: inv.organizationId,
    });
    this.events.publish(
      'user.invitation_accepted',
      inv.organizationId,
      { userId: user.id, email: user.email, name: user.name, role: inv.role, roleName: ROLE_LABELS[inv.role].name },
      { actor, target: { type: 'user', id: user.id } },
    );
  }

  private async findUsable(token: string): Promise<InvitationWithOrg> {
    const inv = (await this.prisma.invitation.findUnique({
      where: { tokenHash: sha256(token) },
      include: { organization: { select: { id: true, name: true, slug: true } }, membership: { include: { user: true } } },
    })) as InvitationWithOrg | null;
    if (!inv || !inv.membership) throw new NotFoundException({ message: 'This invitation link is invalid', code: 'INVITATION_INVALID' });
    if (inv.revokedAt) throw new GoneException({ message: 'This invitation was revoked', code: 'INVITATION_REVOKED' });
    if (inv.acceptedAt) throw new GoneException({ message: 'This invitation has already been used', code: 'INVITATION_ACCEPTED' });
    if (inv.expiresAt <= new Date()) {
      throw new GoneException({ message: 'This invitation has expired. Ask for a new one.', code: 'INVITATION_EXPIRED' });
    }
    return inv;
  }

  private async issueInvitation(organizationId: string, membershipId: string, email: string, role: Role, actor: Actor, note?: string) {
    const raw = generateOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + INVITATION_TTL_DAYS * 86_400_000);
    // Only the newest link works.
    await this.prisma.invitation.updateMany({ where: { membershipId, acceptedAt: null, revokedAt: null }, data: { revokedAt: now } });
    const invitation = await this.prisma.invitation.create({
      data: { organizationId, membershipId, email, role, tokenHash: sha256(raw), invitedById: actor.userId, expiresAt },
    });
    const [org, inviter] = await Promise.all([
      this.org(organizationId),
      actor.userId ? this.prisma.user.findUnique({ where: { id: actor.userId }, select: { name: true } }) : null,
    ]);
    const actionUrl = `${this.config.frontendUrl}/invite?token=${encodeURIComponent(raw)}`;
    const who = inviter?.name ?? org.name;
    await this.safeSend({
      to: email,
      subject: `${who} invited you to join ${org.name} on WaveNexa AI`,
      text: [
        `${who} invited you to join ${org.name} as ${roleName(role)}.`,
        ...(note ? ['', `"${note}"`] : []),
        '',
        `Accept the invitation: ${actionUrl}`,
        '',
        `This link expires in ${INVITATION_TTL_DAYS} days. If you weren't expecting it, you can ignore this email.`,
      ].join('\n'),
      kind: 'invitation',
      actionUrl,
    });
    return invitation;
  }

  private async createMembership(
    organizationId: string,
    userId: string,
    actor: Actor,
    dto: { role: Role; jobTitle?: string | null; departmentId?: string | null },
    status: 'ACTIVE' | 'INVITED',
  ): Promise<Membership> {
    try {
      return await this.prisma.membership.create({
        data: {
          userId,
          organizationId,
          role: dto.role,
          status,
          jobTitle: dto.jobTitle ?? null,
          departmentId: dto.departmentId ?? null,
          invitedById: actor.userId,
          joinedAt: status === 'ACTIVE' ? new Date() : null,
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw memberExists();
      throw err;
    }
  }

  private async assertPlacement(organizationId: string, actor: Actor, dto: { departmentId?: string | null; teamIds?: string[]; customRoleIds?: string[] }) {
    if (dto.departmentId) await this.users.assertBelongs('department', organizationId, [dto.departmentId]);
    if (dto.teamIds?.length) await this.users.assertBelongs('team', organizationId, dto.teamIds);
    if (dto.customRoleIds?.length) {
      if (!actor.permissions.has('member:update-role')) {
        throw new ForbiddenException({ message: 'Missing permission: member:update-role', code: 'INSUFFICIENT_PERMISSIONS' });
      }
      await this.users.assertBelongs('role', organizationId, dto.customRoleIds);
      await this.users.assertCanHandOut(organizationId, actor, dto.customRoleIds);
    }
  }

  private async applyPlacement(organizationId: string, userId: string, actor: Actor, dto: { teamIds?: string[]; customRoleIds?: string[] }) {
    if (dto.teamIds?.length) await this.repo.setTeams(organizationId, userId, dto.teamIds, actor.userId);
    if (dto.customRoleIds?.length) {
      await this.repo.setCustomRoles(organizationId, userId, dto.customRoleIds, actor.userId);
      await this.permissions.invalidate(organizationId);
    }
  }

  private async assertNotMember(organizationId: string, userId: string) {
    const existing = await this.prisma.membership.findUnique({ where: { userId_organizationId: { userId, organizationId } } });
    if (!existing) return;
    if (existing.status === 'INVITED') {
      throw new ConflictException({ message: 'This person already has a pending invitation. Resend it instead.', code: 'ALREADY_INVITED' });
    }
    throw memberExists(existing.status === 'DEACTIVATED');
  }

  private async assertEmailDomainAllowed(organizationId: string, email: string) {
    const settings = await this.prisma.organizationSettings.findUnique({ where: { organizationId }, select: { allowedEmailDomains: true } });
    const allowed = (settings?.allowedEmailDomains ?? []).map((d) => d.toLowerCase());
    if (allowed.length === 0) return;
    const domain = email.split('@')[1]?.toLowerCase() ?? '';
    if (!allowed.some((d) => domain === d || domain.endsWith(`.${d}`))) {
      throw new BadRequestException({
        message: `Only ${allowed.join(', ')} email addresses can join this organization`,
        code: 'EMAIL_DOMAIN_NOT_ALLOWED',
        details: { field: 'email' },
      });
    }
  }

  private async org(organizationId: string) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId }, select: { id: true, name: true, slug: true } });
    if (!org) throw new NotFoundException({ message: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' });
    return org;
  }

  private async safeSend(mail: Parameters<MailService['send']>[0]) {
    try {
      await this.mail.send(mail);
    } catch (err) {
      this.logger.error(`Failed to send ${mail.kind} email: ${(err as Error).message}`);
    }
  }
}

function memberExists(deactivated = false) {
  return new ConflictException({
    message: deactivated
      ? 'This person is already in the organization (deactivated). Reactivate them instead.'
      : 'This person is already a member of the organization',
    code: 'MEMBER_EXISTS',
    details: { field: 'email' },
  });
}

/** "MANAGER", "manager", "Organization Admin", "Employee" → Role; empty → MEMBER; unknown → undefined. */
function parseRole(value: string | undefined): Role | undefined {
  const v = (value ?? '').trim().toLowerCase();
  if (!v) return 'MEMBER';
  return SYSTEM_ROLES.find((r) => r.toLowerCase() === v || ROLE_LABELS[r].name.toLowerCase() === v || (r === 'ADMIN' && v === 'admin'));
}

function clip(v: string | null | undefined, max: number): string | undefined {
  const s = (v ?? '').trim();
  return s ? s.slice(0, max) : undefined;
}
