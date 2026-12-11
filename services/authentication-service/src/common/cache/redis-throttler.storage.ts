import { Injectable } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import { RedisService } from './redis.service.js';

interface Record {
  totalHits: number;
  timeToExpire: number;
  isBlocked: boolean;
  timeToBlockExpire: number;
}

/** Fixed-window counter + block flag in one round trip. Returns [hits, ttlMs, blockTtlMs]. */
const SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl < 0 and hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  blockTtl = tonumber(ARGV[3])
end
return { hits, ttl, blockTtl }
`;

/**
 * Distributed rate limiting: every API replica shares the same counters through Redis.
 * Falls back to an in-process window when Redis is unavailable so limits still apply per replica.
 */
@Injectable()
export class RedisThrottlerStorage implements ThrottlerStorage {
  private readonly memory = new Map<string, { hits: number; expiresAt: number; blockedUntil: number }>();

  constructor(private readonly redis: RedisService) {}

  async increment(key: string, ttl: number, limit: number, blockDuration: number, throttlerName: string): Promise<Record> {
    const block = blockDuration > 0 ? blockDuration : ttl;
    if (this.redis.available) {
      try {
        const base = `wn:throttle:${throttlerName}:${key}`;
        const [hits, ttlMs, blockMs] = (await this.redis.client!.eval(SCRIPT, 2, base, `${base}:block`, ttl, limit, block)) as [
          number,
          number,
          number,
        ];
        const blocked = blockMs > 0;
        return {
          totalHits: hits,
          timeToExpire: Math.ceil(Math.max(ttlMs, 0) / 1000),
          isBlocked: blocked,
          timeToBlockExpire: blocked ? Math.ceil(blockMs / 1000) : 0,
        };
      } catch {
        /* fall back to memory */
      }
    }
    return this.memoryIncrement(`${throttlerName}:${key}`, ttl, limit, block);
  }

  private memoryIncrement(key: string, ttl: number, limit: number, block: number): Record {
    const now = Date.now();
    let entry = this.memory.get(key);
    if (!entry || entry.expiresAt <= now) {
      entry = { hits: 0, expiresAt: now + ttl, blockedUntil: entry?.blockedUntil ?? 0 };
      this.memory.set(key, entry);
    }
    entry.hits++;
    if (entry.blockedUntil <= now && entry.hits > limit) entry.blockedUntil = now + block;
    if (this.memory.size > 50_000) {
      for (const [k, e] of this.memory) if (e.expiresAt <= now && e.blockedUntil <= now) this.memory.delete(k);
    }
    const blocked = entry.blockedUntil > now;
    return {
      totalHits: entry.hits,
      timeToExpire: Math.ceil((entry.expiresAt - now) / 1000),
      isBlocked: blocked,
      timeToBlockExpire: blocked ? Math.ceil((entry.blockedUntil - now) / 1000) : 0,
    };
  }
}
