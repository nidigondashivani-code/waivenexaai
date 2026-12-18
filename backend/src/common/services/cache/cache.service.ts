import { Injectable, Logger } from '@nestjs/common';
import { RedisService } from './redis.service.js';

interface MemoryEntry {
  value: string;
  expiresAt: number;
}

const MAX_MEMORY_ENTRIES = 10_000;
const PREFIX = 'wn:';

/**
 * JSON cache. Redis when available (shared by every API replica), otherwise a bounded in-process map.
 * Cache failures never fail a request: reads miss, writes are dropped.
 */
@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);
  private readonly memory = new Map<string, MemoryEntry>();
  /** Loads in progress, by key (this process only). */
  private readonly loading = new Map<string, Promise<unknown>>();

  constructor(private readonly redis: RedisService) {}

  async get<T>(key: string): Promise<T | undefined> {
    const raw = await this.getRaw(PREFIX + key);
    if (raw === undefined) return undefined;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return undefined;
    }
  }

  async set(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    const raw = JSON.stringify(value);
    if (this.redis.available) {
      try {
        await this.redis.client!.set(PREFIX + key, raw, 'EX', Math.max(1, Math.round(ttlSeconds)));
        return;
      } catch (err) {
        this.logger.warn(`set ${key} failed: ${(err as Error).message}`);
      }
    }
    if (this.memory.size >= MAX_MEMORY_ENTRIES) this.evict();
    this.memory.set(PREFIX + key, { value: raw, expiresAt: Date.now() + ttlSeconds * 1000 });
  }

  async del(...keys: string[]): Promise<void> {
    const full = keys.map((k) => PREFIX + k);
    for (const k of full) this.memory.delete(k);
    // A load that started before the change must not be handed to later callers, nor cached.
    for (const k of keys) this.loading.delete(k);
    if (this.redis.available && full.length) await this.redis.client!.del(...full).catch(() => undefined);
  }

  /**
   * Read-through helper. Concurrent misses on a key share one `load`, so an expired entry costs one
   * set of queries however many requests arrive at once. Treat the result as read-only: callers may share it.
   */
  async wrap<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T> {
    const hit = await this.get<T>(key);
    if (hit !== undefined) return hit;
    const pending = this.loading.get(key) as Promise<T> | undefined;
    if (pending) return pending;

    const current = load();
    this.loading.set(key, current);
    try {
      const value = await current;
      if (this.loading.get(key) === current) await this.set(key, value, ttlSeconds);
      return value;
    } finally {
      if (this.loading.get(key) === current) this.loading.delete(key);
    }
  }

  /**
   * Namespaced invalidation without key scans: keys embed a generation number; bumping it orphans
   * every key of the namespace (they then expire on their own TTL).
   */
  async generation(namespace: string): Promise<number> {
    return (await this.get<number>(`gen:${namespace}`)) ?? 0;
  }

  async bumpGeneration(namespace: string): Promise<void> {
    const next = (await this.generation(namespace)) + 1;
    await this.set(`gen:${namespace}`, next, 7 * 24 * 3600);
  }

  private async getRaw(key: string): Promise<string | undefined> {
    if (this.redis.available) {
      try {
        const v = await this.redis.client!.get(key);
        return v ?? undefined;
      } catch {
        /* fall through to memory */
      }
    }
    const entry = this.memory.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.memory.delete(key);
      return undefined;
    }
    return entry.value;
  }

  private evict(): void {
    const now = Date.now();
    for (const [k, e] of this.memory) if (e.expiresAt <= now) this.memory.delete(k);
    // Still full: drop the oldest 10 % (Map iterates in insertion order).
    if (this.memory.size >= MAX_MEMORY_ENTRIES) {
      let n = Math.ceil(MAX_MEMORY_ENTRIES / 10);
      for (const k of this.memory.keys()) {
        this.memory.delete(k);
        if (--n <= 0) break;
      }
    }
  }
}
