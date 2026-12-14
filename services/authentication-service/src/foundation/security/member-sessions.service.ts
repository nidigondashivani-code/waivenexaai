import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { paginated, pageArgs } from '../../common/http/pagination.js';
import { parseUserAgent } from '../../common/http/user-agent.js';
import { ROLE_RANK, type Role } from '../../common/rbac/rbac.js';
import type { ResolvedMembership } from '../../common/http/express-augment.js';
import { SessionService } from '../../auth/session.service.js';
import { USER_SUMMARY_SELECT, toUserSummary } from '../shared/user-summary.js';
import { AuditService } from '../audit/audit.service.js';
import type { ListMemberSessionsQueryDto, LoginHistoryQueryDto } from './dto/security.dto.js';

const MODULE = 'security';
const LOGIN_ACTIONS = { success: ['auth.login'], failed: ['auth.login_failed'] } as const;

/**
 * Members' sessions and devices, and their sign-in history. Sessions belong to the person (not to one
 * organization), so signing one out ends it everywhere: the UI says so.
 */
@Injectable()
export class MemberSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string, q: ListMemberSessionsQueryDto, currentSessionId: string | null) {
    const memberIds = await this.memberIds(organizationId, q.userId);
    const where = {
      userId: { in: memberIds },
      revokedAt: null,
      expiresAt: { gt: new Date() },
      ...(q.search
        ? { OR: [{ ip: { contains: q.search } }, { userAgent: { contains: q.search, mode: 'insensitive' as const } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.session.findMany({
        where,
        include: { user: { select: USER_SUMMARY_SELECT } },
        orderBy: { lastUsedAt: 'desc' },
        ...pageArgs(q),
      }),
      this.prisma.session.count({ where }),
    ]);
    return paginated(
      rows.map((s) => {
        const ua = parseUserAgent(s.userAgent);
        return {
          id: s.id,
          user: toUserSummary(s.user),
          ip: s.ip ?? null,
          userAgent: s.userAgent ?? null,
          browser: ua.browser,
          os: ua.os,
          device: ua.device,
          deviceLabel: ua.label ?? 'Unknown device',
          rememberMe: s.rememberMe,
          createdAt: s.createdAt,
          lastUsedAt: s.lastUsedAt,
          expiresAt: s.expiresAt,
          current: s.id === currentSessionId,
        };
      }),
      total,
      q,
    );
  }

  async revoke(organizationId: string, sessionId: string, actor: ResolvedMembership) {
    const session = await this.prisma.session.findUnique({ where: { id: sessionId }, include: { user: { select: USER_SUMMARY_SELECT } } });
    if (!session || session.revokedAt) throw notFound();
    const target = await this.prisma.membership.findUnique({
      where: { userId_organizationId: { userId: session.userId, organizationId } },
    });
    if (!target) throw notFound();
    assertCanManage(actor, target.role as Role, session.userId);
    await this.sessions.revokeFamily(sessionId, 'ADMIN_REVOKED');
    await this.audit.record('UPDATE', {
      module: MODULE,
      entityType: 'Session',
      entityId: sessionId,
      before: { revoked: false, userId: session.userId },
      after: { revoked: true, userId: session.userId },
      organizationId,
    });
    this.events.publish('security.session_revoked', organizationId, { sessionId, userId: session.userId, email: session.user?.email }, {
      target: { type: 'user', id: session.userId },
    });
    return { success: true };
  }

  async revokeAllForUser(organizationId: string, userId: string, actor: ResolvedMembership, currentSessionId: string | null) {
    const target = await this.prisma.membership.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
      include: { user: { select: USER_SUMMARY_SELECT } },
    });
    if (!target) throw new NotFoundException({ message: 'Member not found', code: 'MEMBER_NOT_FOUND' });
    assertCanManage(actor, target.role as Role, userId);
    // Never sign the administrator out of the session they are using right now.
    const keep = userId === actor.userId && currentSessionId ? currentSessionId : undefined;
    const revokedCount = await this.sessions.revokeAll(userId, 'ADMIN_REVOKED', keep);
    await this.audit.record('UPDATE', {
      module: MODULE,
      entityType: 'UserSessions',
      entityId: userId,
      before: { activeSessionsRevoked: 0 },
      after: { activeSessionsRevoked: revokedCount },
      organizationId,
    });
    this.events.publish('security.session_revoked', organizationId, { userId, email: target.user?.email, count: revokedCount }, {
      target: { type: 'user', id: userId },
    });
    return { revokedCount };
  }

  /** Successful and failed sign-ins of the organization's members (from the activity log). */
  async loginHistory(organizationId: string, q: LoginHistoryQueryDto) {
    const memberIds = await this.memberIds(organizationId, q.userId);
    const actions = q.status ? [...LOGIN_ACTIONS[q.status]] : [...LOGIN_ACTIONS.success, ...LOGIN_ACTIONS.failed];
    const where = {
      action: { in: actions },
      actorUserId: { in: memberIds },
      ...(q.search ? { OR: [{ ip: { contains: q.search } }, { actorLabel: { contains: q.search, mode: 'insensitive' as const } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.activityLog.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.activityLog.count({ where }),
    ]);
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(rows.map((r) => r.actorUserId).filter((id): id is string => !!id))] } },
      select: USER_SUMMARY_SELECT,
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return paginated(
      rows.map((r) => {
        const meta = (r.metadata ?? {}) as Record<string, unknown>;
        const ua = parseUserAgent(r.userAgent);
        return {
          id: r.id,
          user: toUserSummary(r.actorUserId ? byId.get(r.actorUserId) : null),
          email: r.actorLabel ?? null,
          success: r.action === 'auth.login',
          method: typeof meta.method === 'string' ? meta.method : null,
          reason: typeof meta.reason === 'string' ? meta.reason : null,
          ip: r.ip ?? null,
          deviceLabel: ua.label,
          device: ua.device,
          createdAt: r.createdAt,
        };
      }),
      total,
      q,
    );
  }

  /** Accepted members (active or deactivated); pending invitations are not members yet. */
  private async memberIds(organizationId: string, userId?: string): Promise<string[]> {
    const rows = await this.prisma.membership.findMany({
      where: {
        organizationId,
        status: { not: 'INVITED' as const },
        ...(userId ? { userId } : {}),
      },
      select: { userId: true },
    });
    return rows.map((r) => r.userId);
  }
}

function notFound() {
  return new NotFoundException({ message: 'Session not found', code: 'SESSION_NOT_FOUND' });
}

/** Admins cannot sign out people above them (e.g. an admin cannot sign out the owner). */
function assertCanManage(actor: ResolvedMembership, targetRole: Role, targetUserId: string) {
  if (actor.userId === targetUserId) return;
  if (ROLE_RANK[targetRole] > ROLE_RANK[actor.role]) {
    throw new ForbiddenException({ message: 'You cannot manage the sessions of someone with a higher role', code: 'CANNOT_MANAGE_HIGHER_ROLE' });
  }
}
