import { Injectable, NotFoundException, Optional, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { AppConfigService } from '../config/app-config.service.js';
import { generateOpaqueToken, sha256 } from '../common/security/crypto.js';
import type { RequestMeta } from '../common/http/request-meta.js';
import type { Session } from '../generated/prisma/client.js';
import { AccountPolicyService } from './account-policy.service.js';

export type RevokeReason =
  | 'LOGOUT'
  | 'USER_REVOKED'
  | 'REVOKE_OTHERS'
  | 'PASSWORD_RESET'
  | 'REFRESH_TOKEN_REUSE'
  | 'IDLE_TIMEOUT'
  | 'SESSION_LIMIT'
  | 'ADMIN_REVOKED';

export interface CreatedSession {
  session: Session;
  refreshToken: string;
}

export interface SessionView {
  id: string;
  userAgent: string | null;
  ip: string | null;
  rememberMe: boolean;
  createdAt: Date;
  lastUsedAt: Date;
  expiresAt: Date;
  current: boolean;
}

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    @Optional() private readonly policy?: AccountPolicyService,
  ) {}

  ttlMs(rememberMe: boolean): number {
    return rememberMe
      ? this.config.get('REFRESH_TTL_REMEMBER_DAYS') * 86_400_000
      : this.config.get('REFRESH_TTL_SESSION_HOURS') * 3_600_000;
  }

  /** Creates a session (= refresh token family) and its first refresh token. */
  async create(userId: string, meta: RequestMeta, rememberMe: boolean): Promise<CreatedSession> {
    const expiresAt = new Date(Date.now() + this.ttlMs(rememberMe));
    const refreshToken = generateOpaqueToken();
    const created = await this.prisma.$transaction(async (tx) => {
      const session = await tx.session.create({
        data: { userId, userAgent: meta.userAgent, ip: meta.ip, rememberMe, expiresAt },
      });
      await tx.refreshToken.create({
        data: { sessionId: session.id, tokenHash: sha256(refreshToken), expiresAt },
      });
      return { session, refreshToken };
    });
    await this.enforceSessionLimit(userId, created.session.id);
    return created;
  }

  /** Organization policy "max sessions per user": the least recently used sessions are signed out. */
  private async enforceSessionLimit(userId: string, keepId: string): Promise<void> {
    if (!this.policy) return;
    const { maxSessionsPerUser } = await this.policy.forUser(userId);
    if (!maxSessionsPerUser) return;
    const active = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() }, id: { not: keepId } },
      orderBy: { lastUsedAt: 'desc' },
    });
    for (const s of active.slice(Math.max(0, maxSessionsPerUser - 1))) await this.revokeFamily(s.id, 'SESSION_LIMIT');
  }

  /**
   * Exchanges a refresh token for a new one (rotation). Presenting a token that was already
   * rotated is treated as theft: the whole family (session) is revoked.
   */
  async rotate(rawToken: string, meta: RequestMeta): Promise<CreatedSession> {
    const now = new Date();
    const token = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: sha256(rawToken) },
      include: { session: true },
    });
    if (!token) throw invalidRefresh();

    if (token.rotatedAt) {
      await this.revokeFamily(token.sessionId, 'REFRESH_TOKEN_REUSE');
      throw reusedRefresh();
    }
    const session = token.session;
    if (token.revokedAt || session.revokedAt) throw invalidRefresh('Session has been revoked', 'SESSION_REVOKED');
    if (token.expiresAt <= now || session.expiresAt <= now) throw invalidRefresh('Session expired', 'SESSION_EXPIRED');
    if (this.policy) {
      // Organization policy "session timeout": a session idle for longer than the strictest timeout ends.
      const { sessionTimeoutMinutes } = await this.policy.forUser(session.userId);
      if (sessionTimeoutMinutes && now.getTime() - session.lastUsedAt.getTime() > sessionTimeoutMinutes * 60_000) {
        await this.revokeFamily(session.id, 'IDLE_TIMEOUT');
        throw invalidRefresh('Your session timed out after a period of inactivity', 'SESSION_EXPIRED');
      }
    }

    // Atomically claim the token so two concurrent refreshes cannot both succeed.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: token.id, rotatedAt: null, revokedAt: null },
      data: { rotatedAt: now },
    });
    if (claimed.count !== 1) {
      await this.revokeFamily(token.sessionId, 'REFRESH_TOKEN_REUSE');
      throw reusedRefresh();
    }

    const expiresAt = new Date(now.getTime() + this.ttlMs(session.rememberMe));
    const refreshToken = generateOpaqueToken();
    return this.prisma.$transaction(async (tx) => {
      const next = await tx.refreshToken.create({
        data: { sessionId: session.id, tokenHash: sha256(refreshToken), expiresAt },
      });
      await tx.refreshToken.update({ where: { id: token.id }, data: { replacedById: next.id } });
      const updated = await tx.session.update({
        where: { id: session.id },
        data: {
          lastUsedAt: now,
          expiresAt,
          ip: meta.ip ?? session.ip,
          userAgent: meta.userAgent ?? session.userAgent,
        },
      });
      return { session: updated, refreshToken };
    });
  }

  /** Revokes a session and every refresh token in its family. */
  async revokeFamily(sessionId: string, reason: RevokeReason): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.session.updateMany({
        where: { id: sessionId, revokedAt: null },
        data: { revokedAt: now, revokedReason: reason },
      }),
      this.prisma.refreshToken.updateMany({
        where: { sessionId, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);
  }

  async isActive(sessionId: string, userId: string): Promise<boolean> {
    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    return !!session && session.userId === userId && !session.revokedAt && session.expiresAt > new Date();
  }

  async listActive(userId: string, currentSessionId: string): Promise<SessionView[]> {
    const sessions = await this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      orderBy: { lastUsedAt: 'desc' },
    });
    return sessions.map((s) => ({
      id: s.id,
      userAgent: s.userAgent,
      ip: s.ip,
      rememberMe: s.rememberMe,
      createdAt: s.createdAt,
      lastUsedAt: s.lastUsedAt,
      expiresAt: s.expiresAt,
      current: s.id === currentSessionId,
    }));
  }

  /** Revoke one of the caller's own sessions. */
  async revokeOwn(userId: string, sessionId: string, reason: RevokeReason = 'USER_REVOKED'): Promise<void> {
    const session = await this.prisma.session.findUnique({ where: { id: sessionId } });
    if (!session || session.userId !== userId || session.revokedAt) {
      throw new NotFoundException({ message: 'Session not found', code: 'SESSION_NOT_FOUND' });
    }
    await this.revokeFamily(sessionId, reason);
  }

  /** Revoke every active session of the user, optionally keeping one. Returns the count revoked. */
  async revokeAll(userId: string, reason: RevokeReason, exceptSessionId?: string): Promise<number> {
    const sessions = await this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
    });
    if (sessions.length === 0) return 0;
    const ids = sessions.map((s) => s.id);
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.session.updateMany({
        where: { id: { in: ids }, revokedAt: null },
        data: { revokedAt: now, revokedReason: reason },
      }),
      this.prisma.refreshToken.updateMany({
        where: { sessionId: { in: ids }, revokedAt: null },
        data: { revokedAt: now },
      }),
    ]);
    return ids.length;
  }
}

function invalidRefresh(message = 'Invalid refresh token', code = 'REFRESH_TOKEN_INVALID') {
  return new UnauthorizedException({ message, code });
}
function reusedRefresh() {
  return new UnauthorizedException({
    message: 'Refresh token reuse detected; the session has been revoked',
    code: 'REFRESH_TOKEN_REUSED',
  });
}
