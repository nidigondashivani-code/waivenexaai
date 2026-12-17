import { Injectable } from '@nestjs/common';
import type { Prisma, Session } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { DbClient } from '../../prisma/unit-of-work.js';

/** Sessions (refresh-token families) and their refresh tokens. */
@Injectable()
export class SessionRepository {
  constructor(private readonly prisma: PrismaService) {}

  createSession(
    data: { userId: string; userAgent: string | null; ip: string | null; rememberMe: boolean; expiresAt: Date },
    db: DbClient = this.prisma,
  ): Promise<Session> {
    return db.session.create({ data });
  }

  createRefreshToken(data: { sessionId: string; tokenHash: string; expiresAt: Date }, db: DbClient = this.prisma) {
    return db.refreshToken.create({ data });
  }

  findRefreshTokenWithSession(tokenHash: string) {
    return this.prisma.refreshToken.findUnique({ where: { tokenHash }, include: { session: true } });
  }

  /** Atomically marks the token rotated; returns how many rows were claimed (0 or 1). */
  async claimRefreshToken(id: string, rotatedAt: Date): Promise<number> {
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id, rotatedAt: null, revokedAt: null },
      data: { rotatedAt },
    });
    return claimed.count;
  }

  linkReplacement(id: string, replacedById: string, db: DbClient = this.prisma) {
    return db.refreshToken.update({ where: { id }, data: { replacedById } });
  }

  updateSession(id: string, data: Prisma.SessionUpdateInput, db: DbClient = this.prisma): Promise<Session> {
    return db.session.update({ where: { id }, data });
  }

  findById(id: string): Promise<Session | null> {
    return this.prisma.session.findUnique({ where: { id } });
  }

  /** Unrevoked, unexpired sessions of the user, most recently used first. */
  findActive(userId: string, exceptId?: string): Promise<Session[]> {
    return this.prisma.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() }, ...(exceptId !== undefined ? { id: { not: exceptId } } : {}) },
      orderBy: { lastUsedAt: 'desc' },
    });
  }

  /** Unrevoked sessions of the user (expired included), optionally excluding one. */
  findUnrevoked(userId: string, exceptSessionId?: string): Promise<Session[]> {
    return this.prisma.session.findMany({
      where: {
        userId,
        revokedAt: null,
        ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}),
      },
    });
  }

  /** Revokes a session and every refresh token in its family, in one transaction. */
  async revokeFamily(sessionId: string, reason: string, now: Date): Promise<void> {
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

  /** Revokes several sessions and their refresh tokens, in one transaction. */
  async revokeFamilies(ids: string[], reason: string, now: Date): Promise<void> {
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
  }
}
