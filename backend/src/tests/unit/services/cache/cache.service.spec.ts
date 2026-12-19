import { jest } from '@jest/globals';
import { CacheService } from '#app/services/cache/cache.service.js';
import type { RedisService } from '#app/services/cache/redis.service.js';

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (err: Error) => void;
  const promise = new Promise<T>((res, rej) => ((resolve = res), (reject = rej)));
  return { promise, resolve, reject };
};
const settle = () => new Promise((r) => setImmediate(r));

describe('CacheService.wrap', () => {
  let cache: CacheService;
  beforeEach(() => {
    cache = new CacheService({ available: false, client: null } as unknown as RedisService);
  });

  it('runs one load for concurrent misses on a key, and keeps keys apart', async () => {
    const load = jest.fn(async () => 'a');
    const other = jest.fn(async () => 'b');
    const results = await Promise.all([cache.wrap('org-a', 60, load), cache.wrap('org-a', 60, load), cache.wrap('org-b', 60, other)]);
    expect(results).toEqual(['a', 'a', 'b']);
    expect(load).toHaveBeenCalledTimes(1);
    expect(await cache.wrap('org-a', 60, load)).toBe('a');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('neither shares nor stores a load that started before the key was invalidated', async () => {
    const stale = deferred<string>();
    const first = cache.wrap('k', 60, () => stale.promise);
    await settle();
    await cache.del('k');
    expect(await cache.wrap('k', 60, async () => 'fresh')).toBe('fresh');
    stale.resolve('stale');
    expect(await first).toBe('stale');
    expect(await cache.get('k')).toBe('fresh');
  });

  it('does not remember a failed load', async () => {
    const failing = deferred<string>();
    const both = [cache.wrap('k', 60, () => failing.promise), cache.wrap('k', 60, () => failing.promise)];
    const outcomes = Promise.allSettled(both);
    await settle();
    failing.reject(new Error('db down'));
    expect((await outcomes).map((o) => o.status)).toEqual(['rejected', 'rejected']);
    expect(await cache.wrap('k', 60, async () => 'ok')).toBe('ok');
  });
});
