import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

/**
 * Organization API keys end to end: shown-once secrets, scope ⊆ creator's permissions, status
 * filters, regenerate (old secret dead immediately), update, revoke, delete, usage statistics,
 * RBAC, audit and activity.
 */
describe('API keys (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let keyId = '';
  let rawKey = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    await f.usePlan('business');
    manager = await f.member('manager@example.com', 'ADMIN');
    viewer = await f.member('viewer@example.com', 'MEMBER');
  });

  afterAll(async () => {
    await f?.close();
  });

  it('creates a key and returns the secret exactly once', async () => {
    const res = await f.http
      .post(`${f.base}/api-keys`)
      .set(f.as(f.owner.token))
      .send({ name: '  CI pipeline ', scopes: ['department:read', 'department:create'] })
      .expect(201);
    expect(res.body.key).toMatch(/^wnk_[A-Za-z0-9_-]{43}$/);
    expect(res.body.apiKey).toMatchObject({
      name: 'CI pipeline',
      kind: 'ORGANIZATION',
      status: 'ACTIVE',
      scopes: ['department:read', 'department:create'],
      prefix: res.body.key.slice(0, 12),
      createdBy: { id: f.owner.userId },
    });
    expect(res.body.apiKey).not.toHaveProperty('keyHash');
    keyId = res.body.apiKey.id;
    rawKey = res.body.key;

    const detail = await f.http.get(`${f.base}/api-keys/${keyId}`).set(f.as(f.owner.token)).expect(200);
    expect(JSON.stringify(detail.body)).not.toContain(rawKey);
    expect(detail.body).not.toHaveProperty('key');

    // The key works within its scopes.
    await f.http.get(`${f.base}/departments`).set('x-api-key', rawKey).expect(200);
    await f.http.get(`${f.base}/users/lookup`).set('x-api-key', rawKey).expect(403);
  });

  it('validates scopes: unknown → 400, not held by the creator → 403', async () => {
    await f.http
      .post(`${f.base}/api-keys`)
      .set(f.as(f.owner.token))
      .send({ name: 'Bad', scopes: ['nothing:here'] })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('SCOPE_UNKNOWN'));
    await f.http
      .post(`${f.base}/api-keys`)
      .set(f.as(f.owner.token))
      .send({ name: 'Bad', scopes: ['not a scope'] })
      .expect(400);
    await f.http
      .post(`${f.base}/api-keys`)
      .set(f.as(f.owner.token))
      .send({ name: 'Past', scopes: [], expiresAt: '2001-01-01T00:00:00Z' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('EXPIRY_IN_PAST'));

    // An admin with apikey:create but without billing:manage can't grant billing:manage.
    const admin = await f.member('admin@example.com', 'ADMIN');
    await f.http
      .post(`${f.base}/api-keys`)
      .set(f.as(admin.token))
      .send({ name: 'Escalate', scopes: ['billing:manage'] })
      .expect(403)
      .expect(({ body }) => expect(body.code).toBe('SCOPE_NOT_GRANTABLE'));

    const scopes = await f.http.get(`${f.base}/api-keys/scopes`).set(f.as(admin.token)).expect(200);
    const keys = scopes.body.flatMap((g: { scopes: { key: string }[] }) => g.scopes.map((s) => s.key));
    expect(keys).toContain('department:read');
    expect(keys).not.toContain('billing:manage');
    expect(scopes.body.find((g: { module: string }) => g.module === 'Departments')).toBeTruthy();
  });

  it('enforces permissions: admins read, employees nothing', async () => {
    await f.http.get(`${f.base}/api-keys`).set(f.as(manager.token)).expect(200);
    await f.http.get(`${f.base}/api-keys`).set(f.as(viewer.token)).expect(403);
    await f.http.get(`${f.base}/api-keys/${keyId}`).set(f.as(viewer.token)).expect(403);
    await f.http.post(`${f.base}/api-keys`).set(f.as(viewer.token)).send({ name: 'Nope', scopes: [] }).expect(403);
    await f.http.post(`${f.base}/api-keys/${keyId}/revoke`).set(f.as(viewer.token)).expect(403);
  });

  it('lists with search, status filter and pagination', async () => {
    const expiring = await f.http
      .post(`${f.base}/api-keys`)
      .set(f.as(f.owner.token))
      .send({ name: 'Short lived', scopes: ['member:read'], expiresAt: new Date(Date.now() + 3600_000).toISOString() })
      .expect(201);
    await f.http.post(`${f.base}/api-keys`).set(f.as(f.owner.token)).send({ name: 'Zapier', scopes: [] }).expect(201);
    // Expire one directly in the store.
    f.db.tables.apiKey.find((k) => k.id === expiring.body.apiKey.id)!.expiresAt = new Date(Date.now() - 1000);

    const all = await f.http.get(`${f.base}/api-keys?pageSize=2&sort=name&order=asc`).set(f.as(f.owner.token)).expect(200);
    expect(all.body).toMatchObject({ total: 3, pageCount: 2 });
    expect(all.body.items.map((k: { name: string }) => k.name)).toEqual(['CI pipeline', 'Short lived']);

    const expired = await f.http.get(`${f.base}/api-keys?status=expired`).set(f.as(f.owner.token)).expect(200);
    expect(expired.body.items.map((k: { name: string; status: string }) => [k.name, k.status])).toEqual([['Short lived', 'EXPIRED']]);
    const active = await f.http.get(`${f.base}/api-keys?status=active`).set(f.as(f.owner.token)).expect(200);
    expect(active.body.total).toBe(2);
    const search = await f.http.get(`${f.base}/api-keys?search=zap`).set(f.as(f.owner.token)).expect(200);
    expect(search.body.items.map((k: { name: string }) => k.name)).toEqual(['Zapier']);
    await f.http.get(`${f.base}/api-keys?status=bogus`).set(f.as(f.owner.token)).expect(400);
  });

  it('updates name, scopes and expiry; scope changes apply immediately', async () => {
    const res = await f.http
      .patch(`${f.base}/api-keys/${keyId}`)
      .set(f.as(f.owner.token))
      .send({ name: 'CI', scopes: ['member:read'], expiresAt: new Date(Date.now() + 86_400_000).toISOString() })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'CI', scopes: ['member:read'] });
    expect(res.body.expiresAt).toBeTruthy();
    await f.http.get(`${f.base}/users/lookup`).set('x-api-key', rawKey).expect(200);
    await f.http.get(`${f.base}/departments`).set('x-api-key', rawKey).expect(403);
    const cleared = await f.http.patch(`${f.base}/api-keys/${keyId}`).set(f.as(f.owner.token)).send({ expiresAt: null }).expect(200);
    expect(cleared.body.expiresAt).toBeNull();
  });

  it('regenerates: new secret, same settings, old secret rejected immediately', async () => {
    const res = await f.http.post(`${f.base}/api-keys/${keyId}/regenerate`).set(f.as(f.owner.token)).expect(200);
    expect(res.body.key).not.toBe(rawKey);
    expect(res.body.apiKey).toMatchObject({ id: keyId, name: 'CI', scopes: ['member:read'], status: 'ACTIVE' });
    await f.http.get(`${f.base}/users/lookup`).set('x-api-key', rawKey).expect(401);
    await f.http.get(`${f.base}/users/lookup`).set('x-api-key', res.body.key).expect(200);
    rawKey = res.body.key;
  });

  it('reports usage: 30 zero-filled days and recent requests', async () => {
    await f.flush();
    const res = await f.http.get(`${f.base}/api-keys/${keyId}/usage`).set(f.as(f.owner.token)).expect(200);
    expect(res.body.daily).toHaveLength(30);
    const today = new Date().toISOString().slice(0, 10);
    expect(res.body.daily[29]).toMatchObject({ date: today });
    expect(res.body.daily[29].count).toBeGreaterThanOrEqual(5);
    expect(res.body.daily[29].errors).toBeGreaterThanOrEqual(2);
    expect(res.body.totals.requests).toBe(res.body.daily[29].count);
    expect(res.body.recent[0]).toMatchObject({ method: 'GET', path: `${f.base}/users/lookup`, statusCode: 200 });
  });

  it('revokes (key rejected, cannot be edited or regenerated) and deletes', async () => {
    const res = await f.http.post(`${f.base}/api-keys/${keyId}/revoke`).set(f.as(f.owner.token)).expect(200);
    expect(res.body.status).toBe('REVOKED');
    await f.http
      .get(`${f.base}/users/lookup`)
      .set('x-api-key', rawKey)
      .expect(401)
      .expect(({ body }) => expect(body.code).toBe('API_KEY_REVOKED'));
    await f.http.post(`${f.base}/api-keys/${keyId}/regenerate`).set(f.as(f.owner.token)).expect(409);
    await f.http.patch(`${f.base}/api-keys/${keyId}`).set(f.as(f.owner.token)).send({ name: 'Renamed' }).expect(409);
    const revoked = await f.http.get(`${f.base}/api-keys?status=revoked`).set(f.as(f.owner.token)).expect(200);
    expect(revoked.body.items.map((k: { id: string }) => k.id)).toEqual([keyId]);

    await f.http.delete(`${f.base}/api-keys/${keyId}`).set(f.as(f.owner.token)).expect(200);
    await f.http.get(`${f.base}/api-keys/${keyId}`).set(f.as(f.owner.token)).expect(404);
  });

  it('writes audit records (no secrets) and activity entries', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.entityId === keyId);
    expect(audits.map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'UPDATE', 'UPDATE', 'UPDATE', 'DELETE']);
    expect(JSON.stringify(audits)).not.toContain(rawKey);
    expect(audits.every((a) => a.module === 'apikeys' && a.entityType === 'ApiKey')).toBe(true);

    const activity = f.db.tables.activityLog.filter((a) => a.targetId === keyId).map((a) => a.action);
    expect(activity).toEqual(
      expect.arrayContaining(['apikey.created', 'apikey.updated', 'apikey.regenerated', 'apikey.revoked', 'apikey.deleted']),
    );
  });

  it('keeps tenants apart', async () => {
    const other = await f.signUp('other-owner@example.com');
    const org = await f.http.post('/api/v1/organizations').set(f.as(other.token)).send({ name: 'Other Org' }).expect(201);
    await f.usePlan('business', org.body.id);
    const created = await f.http
      .post(`/api/v1/organizations/${org.body.id}/api-keys`)
      .set(f.as(other.token))
      .send({ name: 'Theirs', scopes: [] })
      .expect(201);
    await f.http.get(`${f.base}/api-keys/${created.body.apiKey.id}`).set(f.as(f.owner.token)).expect(404);
    await f.http.get(`/api/v1/organizations/${org.body.id}/api-keys`).set(f.as(f.owner.token)).expect(403);
  });
});
