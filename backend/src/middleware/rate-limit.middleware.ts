import type { RequestHandler } from 'express';
import { createHash } from 'node:crypto';
import { isIP, SocketAddress } from 'node:net';
import type { AppConfigService } from '#app/config/app-config.service.js';
import type { RateLimitStorage } from '#app/services/cache/rate-limit.storage.js';
import { TooManyRequestsException } from '#app/utils/http-exceptions.js';

const envInt = (key: string, fallback: number) => {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Builds a limiter for one route; `name` identifies the route, so each has its own counter per client. */
export type RateLimiter = (name: string) => RequestHandler;

export interface RateLimiters {
  /** THROTTLE_LIMIT requests per THROTTLE_TTL_MS (every route without a stricter limiter). */
  rateLimit: RateLimiter;
  /** THROTTLE_AUTH_LIMIT: credentials, codes, password resets. */
  authRateLimit: RateLimiter;
  /** VOICE_SYNTHESIS_RATE_LIMIT: each request spends provider credits. */
  synthesisRateLimit: RateLimiter;
  /** LLM_RATE_LIMIT: each request runs the language model. */
  llmRateLimit: RateLimiter;
}

export function createRateLimiters(config: AppConfigService, storage: RateLimitStorage): RateLimiters {
  const limiter =
    (limit: () => number, ttl: () => number): RateLimiter =>
    (name) =>
    async (req, res, next) => {
      const max = limit();
      const window = ttl();
      const key = createHash('sha256').update(`${name}-${clientKey(req.ip)}`).digest('hex');
      const hit = await storage.increment(key, window, max, window, 'default');
      if (hit.isBlocked) {
        res.setHeader('Retry-After', hit.timeToBlockExpire);
        throw new TooManyRequestsException('Too many requests. Please try again later.');
      }
      res.setHeader('X-RateLimit-Limit', max);
      res.setHeader('X-RateLimit-Remaining', Math.max(0, max - hit.totalHits));
      res.setHeader('X-RateLimit-Reset', hit.timeToExpire);
      next();
    };
  const ttl = () => envInt('THROTTLE_TTL_MS', 60_000);
  return {
    rateLimit: limiter(
      () => config.get('THROTTLE_LIMIT'),
      () => config.get('THROTTLE_TTL_MS'),
    ),
    authRateLimit: limiter(() => envInt('THROTTLE_AUTH_LIMIT', 10), ttl),
    synthesisRateLimit: limiter(() => envInt('VOICE_SYNTHESIS_RATE_LIMIT', 30), ttl),
    llmRateLimit: limiter(() => envInt('LLM_RATE_LIMIT', 20), ttl),
  };
}

/** One counter per IPv4 address or IPv6 /64, since a single IPv6 client usually owns a whole /64. */
export function clientKey(ip: string | undefined): string {
  if (!ip) return 'unknown';
  const address = ip.split('%')[0]!;
  if (isIP(address) !== 6) return address;
  const normalized = new SocketAddress({ address, family: 'ipv6' }).address;
  const mapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1]!;
  if (normalized === '::1') return normalized;
  const [head = '', tail = ''] = normalized.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const gap = normalized.includes('::') ? Math.max(0, 8 - left.length - right.length) : 0;
  return `${[...left, ...Array<string>(gap).fill('0'), ...right].slice(0, 4).join(':')}::/64`;
}
