import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { CacheService } from '../../common/cache/cache.service.js';
import { RequestContext } from '../../common/context/request-context.js';
import { getRequestMeta } from '../../common/http/request-meta.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { UsageService } from '../billing/usage.service.js';
import { hashApiKey, looksLikeApiKey } from './api-key-format.js';

export interface AuthenticatedApiKey {
  id: string;
  organizationId: string;
  kind: 'ORGANIZATION' | 'PERSONAL';
  /** Owner of a personal access token */
  userId: string | null;
  name: string;
  scopes: string[];
}

interface CachedKey extends AuthenticatedApiKey {
  expiresAt: string | null;
  revoked: boolean;
  userEmail: string | null;
}

const CACHE_TTL = 60;
const startOfUtcDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** `x-api-key: wnk_…` or `Authorization: Bearer wnk_…` */
export function extractApiKey(req: Request): string | null {
  const header = req.headers['x-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();
  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.startsWith('Bearer wnk_')) return auth.slice(7).trim();
  return null;
}

/**
 * Authenticates API keys for every route (JwtAuthGuard delegates here) and records usage:
 * last used, daily counters, the developer request log and the organization's `api_calls` meter.
 */
@Injectable()
export class ApiKeyAuthService {
  private readonly logger = new Logger('ApiKeyAuth');

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly usage: UsageService,
  ) {}

  async authenticate(raw: string, req: Request, res: Response): Promise<AuthenticatedApiKey> {
    const invalid = () => new UnauthorizedException({ message: 'Invalid API key', code: 'API_KEY_INVALID' });
    if (!looksLikeApiKey(raw)) throw invalid();
    const hash = hashApiKey(raw);
    const key = await this.lookup(hash);
    if (!key) throw invalid();
    if (key.revoked) throw new UnauthorizedException({ message: 'This API key has been deactivated', code: 'API_KEY_REVOKED' });
    if (key.expiresAt && Date.parse(key.expiresAt) <= Date.now()) {
      throw new UnauthorizedException({ message: 'This API key has expired', code: 'API_KEY_EXPIRED' });
    }

    const principal: AuthenticatedApiKey = {
      id: key.id,
      organizationId: key.organizationId,
      kind: key.kind,
      userId: key.userId,
      name: key.name,
      scopes: key.scopes,
    };
    req.apiKey = principal;
    if (key.kind === 'PERSONAL' && key.userId) {
      req.user = { id: key.userId, email: key.userEmail ?? '', sessionId: '' };
    }
    RequestContext.patch({
      apiKeyId: key.id,
      organizationId: key.organizationId,
      ...(key.kind === 'PERSONAL' && key.userId ? { userId: key.userId, userEmail: key.userEmail ?? undefined } : {}),
    });
    this.trackUsage(principal, req, res);
    return principal;
  }

  /** Drop the cached record so revocation / scope changes apply immediately. */
  invalidate(keyHash: string): Promise<void> {
    return this.cache.del(`apikey:${keyHash}`);
  }

  private lookup(hash: string): Promise<CachedKey | null> {
    return this.cache.wrap(`apikey:${hash}`, CACHE_TTL, async () => {
      const row = await this.prisma.apiKey.findUnique({ where: { keyHash: hash } });
      if (!row) return null;
      let userEmail: string | null = null;
      if (row.userId) {
        userEmail = (await this.prisma.user.findUnique({ where: { id: row.userId }, select: { email: true } }))?.email ?? null;
      }
      return {
        id: row.id,
        organizationId: row.organizationId,
        kind: row.kind,
        userId: row.userId,
        name: row.name,
        scopes: row.scopes,
        expiresAt: row.expiresAt?.toISOString() ?? null,
        revoked: row.revokedAt !== null,
        userEmail,
      };
    });
  }

  /** Written after the response is sent so it never delays the caller. */
  private trackUsage(key: AuthenticatedApiKey, req: Request, res: Response): void {
    const started = process.hrtime.bigint();
    const meta = getRequestMeta(req);
    res.once('finish', () => {
      const durationMs = Number((process.hrtime.bigint() - started) / 1_000_000n);
      const failed = res.statusCode >= 400;
      const date = startOfUtcDay();
      void Promise.all([
        this.prisma.apiKey.update({
          where: { id: key.id },
          data: { lastUsedAt: new Date(), lastUsedIp: meta.ip, usageCount: { increment: 1 } },
        }),
        this.prisma.apiKeyUsage.upsert({
          where: { apiKeyId_date: { apiKeyId: key.id, date } },
          create: { apiKeyId: key.id, date, count: 1, errors: failed ? 1 : 0 },
          update: { count: { increment: 1 }, ...(failed ? { errors: { increment: 1 } } : {}) },
        }),
        this.prisma.apiRequestLog.create({
          data: {
            organizationId: key.organizationId,
            apiKeyId: key.id,
            method: req.method,
            path: (req.originalUrl ?? req.url).split('?')[0]!.slice(0, 500),
            statusCode: res.statusCode,
            durationMs,
            ip: meta.ip,
            userAgent: meta.userAgent,
            requestId: req.id ?? null,
          },
        }),
        this.usage.increment(key.organizationId, 'api_calls', 1),
      ]).catch((err) => this.logger.warn(`Usage tracking failed for key ${key.id}: ${(err as Error).message}`));
    });
  }
}
