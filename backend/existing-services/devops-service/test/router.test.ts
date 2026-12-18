import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HttpError } from '../src/http/errors.ts';
import { Router } from '../src/http/router.ts';

describe('Router', () => {
  const router = new Router()
    .get('/deployments', { role: 'viewer' }, () => 'list')
    .get('/deployments/:name', { role: 'viewer' }, () => 'one')
    .post('/deployments/:name/restart', { role: 'operator', audit: 'deployment.restart' }, () => 'restart');

  it('matches static and parameterised paths', () => {
    assert.equal(router.match('GET', '/deployments')?.route.pattern, '/deployments');
    const m = router.match('GET', '/deployments/api-voice');
    assert.equal(m?.route.pattern, '/deployments/:name');
    assert.deepEqual(m?.params, { name: 'api-voice' });
    assert.equal(router.match('POST', '/deployments/api/restart')?.route.audit, 'deployment.restart');
  });

  it('ignores a trailing slash', () => {
    assert.equal(router.match('GET', '/deployments/')?.route.pattern, '/deployments');
  });

  it('returns null for unknown paths', () => {
    assert.equal(router.match('GET', '/nope'), null);
    assert.equal(router.match('GET', '/deployments/api/restart/extra'), null);
  });

  it('answers 405 when the path exists for another method', () => {
    assert.throws(() => router.match('POST', '/deployments'), (err: unknown) => err instanceof HttpError && err.status === 405);
  });

  it('rejects malformed or traversal parameters', () => {
    for (const bad of ['%2E%2E', '..%2Fsecrets', '-leading', '%00']) {
      assert.throws(() => router.match('GET', `/deployments/${bad}`), (err: unknown) => err instanceof HttpError && err.status === 400, bad);
    }
  });
});
