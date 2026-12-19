import { Logger } from '#app/logs/logger.js';
import { UnauthorizedException } from '#app/utils/http-exceptions.js';
import type { Request, Response } from 'express';
import { CacheService } from '#app/services/cache/cache.service.js';
import { RequestContext } from '#app/utils/request-context.js';
import { getRequestMeta } from '#app/utils/request-meta.js';
import { ApiKeyAuthenticator, type AuthenticatedApiKey } from '#app/interfaces/common/api-key-authenticator.interface.js';
import { UsageService } from '#app/services/billing/usage.service.js';
import { hashApiKey, looksLikeApiKey } from '#app/utils/api-keys/api-key-format.js';
import { ApiKeyAuthRepository } from '#app/repositories/api-keys/api-key-auth.repository.js';

export { extractApiKey, type AuthenticatedApiKey } from '#app/interfaces/common/api-key-authenticator.interface.js';

interface CachedKey extends AuthenticatedApiKey {
  expiresAt: string | null;
  revoked: boolean;
  userEmail: string | null;
}

const CACHE_TTL = 60;
const startOfUtcDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/**
 * Authenticates API keys for every route (the authenticate middleware delegates here) and records usage:
 * last used, daily counters, the developer request log and the organization's `api_calls` meter.
 */
export class ApiKeyAuthService implements ApiKeyAuthenticator {
  private readonly logger = new Logger('ApiKeyAuth');

  constructor(
    private readonly repo: ApiKeyAuthRepository,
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
      const row = await this.repo.findByHash(hash);
      if (!row) return null;
      let userEmail: string | null = null;
      if (row.userId) {
        userEmail = await this.repo.userEmail(row.userId);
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
        this.repo.markUsed(key.id, meta.ip),
        this.repo.incrementDailyUsage(key.id, date, failed),
        this.repo.logRequest({
          organizationId: key.organizationId,
          apiKeyId: key.id,
          method: req.method,
          path: (req.originalUrl ?? req.url).split('?')[0]!.slice(0, 500),
          statusCode: res.statusCode,
          durationMs,
          ip: meta.ip,
          userAgent: meta.userAgent,
          requestId: req.id ?? null,
        }),
        this.usage.increment(key.organizationId, 'api_calls', 1),
      ]).catch((err) => this.logger.warn(`Usage tracking failed for key ${key.id}: ${(err as Error).message}`));
    });
  }
}
