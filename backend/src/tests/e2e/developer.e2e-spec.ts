import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { sha256 } from '#app/utils/crypto.js';

/**
 * Developer portal end to end: overview, personal access tokens (own only, act as their user capped
 * by scopes), OAuth apps (validated redirect URIs, hashed secret shown once, rotation), request logs
 * with filters, RBAC, audit and activity.
 */
describe('Developer portal (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let token = '';
  let tokenId = '';
  let appId = '';
  let clientSecret = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    await f.usePlan('business');
    admin = await f.member('admin@example.com', 'ADMIN');
    manager = await f.member('manager@example.com', 'MEMBER');
  });

  afterAll(async () => {
    await f?.close();
  });

  it('requires developer:access', async () => {
    await f.http.get(`${f.base}/developer/overview`).set(f.as(manager.token)).expect(403);
    await f.http.get(`${f.base}/developer/tokens`).set(f.as(manager.token)).expect(403);
    await f.http.get(`${f.base}/developer/oauth-apps`).set(f.as(manager.token)).expect(403);
    await f.http.get(`${f.base}/developer/logs`).set(f.as(manager.token)).expect(403);
  });

  it('returns the overview with base URLs and docs links', async () => {
    const res = await f.http.get(`${f.base}/developer/overview`).set(f.as(admin.token)).expect(200);
    expect(res.body).toMatchObject({
      organizationId: f.orgId,
      apiBaseUrl: 'http://localhost:4000/api/v1',
      organizationBaseUrl: `http://localhost:4000/api/v1/organizations/${f.orgId}`,
      docsUrl: 'http://localhost:4000/docs',
      openApiUrl: 'http://localhost:4000/docs/json',
      authentication: { apiKeyHeader: 'x-api-key' },
      counts: { apiKeys: 0, personalTokens: 0, oauthApps: 0, webhooks: 0 },
    });
  });

  describe('personal access tokens', () => {
    it('creates a token bound to the caller, shown once', async () => {
      const res = await f.http
        .post(`${f.base}/developer/tokens`)
        .set(f.as(admin.token))
        .send({ name: 'Local scripts', scopes: ['department:read', 'department:create', 'developer:access'] })
        .expect(201);
      expect(res.body.key).toMatch(/^wnk_/);
      expect(res.body.apiKey).toMatchObject({ kind: 'PERSONAL', name: 'Local scripts', status: 'ACTIVE', createdBy: { id: admin.userId } });
      token = res.body.key;
      tokenId = res.body.apiKey.id;
      expect(f.db.tables.apiKey.find((k) => k.id === tokenId)).toMatchObject({ userId: admin.userId, kind: 'PERSONAL' });
    });

    it('acts as its user, capped by its scopes', async () => {
      const created = await f.http.post(`${f.base}/departments`).set('x-api-key', token).send({ name: 'Platform' }).expect(201);
      await f.flush();
      const audit = f.db.tables.auditLog.find((a) => a.entityId === created.body.id)!;
      expect(audit).toMatchObject({ actorUserId: admin.userId });
      await f.http.get(`${f.base}/users/lookup`).set('x-api-key', token).expect(403); // member:read not in scopes
    });

    it('rejects scopes the user does not hold and requires at least one scope', async () => {
      await f.http
        .post(`${f.base}/developer/tokens`)
        .set(f.as(admin.token))
        .send({ name: 'Escalate', scopes: ['billing:manage'] })
        .expect(403)
        .expect(({ body }) => expect(body.code).toBe('SCOPE_NOT_GRANTABLE'));
      await f.http.post(`${f.base}/developer/tokens`).set(f.as(admin.token)).send({ name: 'Empty', scopes: [] }).expect(400);
    });

    it('lists only the caller’s own tokens', async () => {
      await f.http.post(`${f.base}/developer/tokens`).set(f.as(f.owner.token)).send({ name: 'Owner token', scopes: ['org:read'] }).expect(201);
      // An organization key must not appear among personal tokens.
      await f.http.post(`${f.base}/api-keys`).set(f.as(f.owner.token)).send({ name: 'Org key', scopes: [] }).expect(201);
      const mine = await f.http.get(`${f.base}/developer/tokens`).set(f.as(admin.token)).expect(200);
      expect(mine.body.items.map((k: { name: string }) => k.name)).toEqual(['Local scripts']);
      const owners = await f.http.get(`${f.base}/developer/tokens`).set(f.as(f.owner.token)).expect(200);
      expect(owners.body.items.map((k: { name: string }) => k.name)).toEqual(['Owner token']);
      // Someone else's token is invisible.
      await f.http.post(`${f.base}/developer/tokens/${tokenId}/revoke`).set(f.as(f.owner.token)).expect(404);
      // Personal tokens don't show up on the organization keys page either.
      const orgKeys = await f.http.get(`${f.base}/api-keys`).set(f.as(f.owner.token)).expect(200);
      expect(orgKeys.body.items.map((k: { name: string }) => k.name)).toEqual(['Org key']);
      await f.http.get(`${f.base}/api-keys/${tokenId}`).set(f.as(f.owner.token)).expect(404);
    });

    it('offers grantable scopes grouped by module', async () => {
      const res = await f.http.get(`${f.base}/developer/tokens/scopes`).set(f.as(admin.token)).expect(200);
      const keys = res.body.flatMap((g: { scopes: { key: string }[] }) => g.scopes.map((s) => s.key));
      expect(keys).toContain('developer:access');
      expect(keys).not.toContain('org:delete');
    });
  });

  describe('request logs', () => {
    it('lists API requests with method, status class, key and path filters', async () => {
      await f.flush();
      const all = await f.http.get(`${f.base}/developer/logs`).set(f.as(admin.token)).expect(200);
      expect(all.body.total).toBe(2);
      expect(all.body.items[0]).toMatchObject({ method: 'GET', statusCode: 403, apiKey: { id: tokenId, name: 'Local scripts', kind: 'PERSONAL' } });

      const posts = await f.http.get(`${f.base}/developer/logs?method=POST`).set(f.as(admin.token)).expect(200);
      expect(posts.body.items.map((r: { statusCode: number }) => r.statusCode)).toEqual([201]);
      const errors = await f.http.get(`${f.base}/developer/logs?statusClass=4xx`).set(f.as(admin.token)).expect(200);
      expect(errors.body.total).toBe(1);
      const byKey = await f.http.get(`${f.base}/developer/logs?apiKeyId=${tokenId}&search=departments`).set(f.as(admin.token)).expect(200);
      expect(byKey.body.total).toBe(1);
      const old = await f.http.get(`${f.base}/developer/logs?to=2001-01-01T00:00:00Z`).set(f.as(admin.token)).expect(200);
      expect(old.body.total).toBe(0);
      await f.http.get(`${f.base}/developer/logs?statusClass=6xx`).set(f.as(admin.token)).expect(400);
    });
  });

  it('revokes and deletes own tokens', async () => {
    const res = await f.http.post(`${f.base}/developer/tokens/${tokenId}/revoke`).set(f.as(admin.token)).expect(200);
    expect(res.body.status).toBe('REVOKED');
    await f.http.get(`${f.base}/departments`).set('x-api-key', token).expect(401);
    await f.http.delete(`${f.base}/developer/tokens/${tokenId}`).set(f.as(admin.token)).expect(200);
    const mine = await f.http.get(`${f.base}/developer/tokens`).set(f.as(admin.token)).expect(200);
    expect(mine.body.total).toBe(0);
  });

  describe('OAuth apps', () => {
    it('registers an app: client id, hashed secret shown once', async () => {
      const res = await f.http
        .post(`${f.base}/developer/oauth-apps`)
        .set(f.as(admin.token))
        .send({
          name: 'Acme Helpdesk',
          homepageUrl: 'https://helpdesk.acme.com',
          redirectUris: ['https://helpdesk.acme.com/oauth/callback', 'http://localhost:5173/callback'],
          scopes: ['member:read'],
        })
        .expect(201);
      expect(res.body.clientSecret).toMatch(/^wncs_/);
      expect(res.body.app).toMatchObject({ name: 'Acme Helpdesk', scopes: ['member:read'], redirectUris: ['https://helpdesk.acme.com/oauth/callback', 'http://localhost:5173/callback'] });
      expect(res.body.app.clientId).toMatch(/^wnc_[0-9a-f]{32}$/);
      expect(res.body.app).not.toHaveProperty('clientSecretHash');
      appId = res.body.app.id;
      clientSecret = res.body.clientSecret;
      expect(f.db.tables.oAuthApp.find((a) => a.id === appId)!.clientSecretHash).toBe(sha256(clientSecret));
    });

    it('validates redirect URIs and scopes', async () => {
      const post = (body: Record<string, unknown>) => f.http.post(`${f.base}/developer/oauth-apps`).set(f.as(admin.token)).send({ name: 'Bad app', scopes: [], ...body });
      for (const uri of ['http://evil.example.com/cb', 'https://example.com/cb#frag', 'https://*.example.com/cb', '/relative', 'javascript:alert(1)']) {
        await post({ redirectUris: [uri] }).expect(400).expect(({ body }) => expect(body.code).toBe('REDIRECT_URI_INVALID'));
      }
      await post({ redirectUris: [] }).expect(400);
      await post({ redirectUris: ['https://ok.example.com/cb'], scopes: ['billing:manage'] }).expect(403);
      await post({ redirectUris: ['https://ok.example.com/cb'], homepageUrl: 'not a url' }).expect(400);
    });

    it('lists, updates and rotates the secret', async () => {
      const list = await f.http.get(`${f.base}/developer/oauth-apps`).set(f.as(admin.token)).expect(200);
      expect(list.body.map((a: { id: string }) => a.id)).toEqual([appId]);
      expect(JSON.stringify(list.body)).not.toContain(clientSecret);

      const upd = await f.http
        .patch(`${f.base}/developer/oauth-apps/${appId}`)
        .set(f.as(admin.token))
        .send({ description: 'Support desk integration', redirectUris: ['https://helpdesk.acme.com/v2/callback'] })
        .expect(200);
      expect(upd.body).toMatchObject({ description: 'Support desk integration', redirectUris: ['https://helpdesk.acme.com/v2/callback'] });

      const rotated = await f.http.post(`${f.base}/developer/oauth-apps/${appId}/rotate-secret`).set(f.as(admin.token)).expect(200);
      expect(rotated.body.clientSecret).not.toBe(clientSecret);
      expect(rotated.body.app.clientId).toBe(upd.body.clientId);
      expect(f.db.tables.oAuthApp.find((a) => a.id === appId)!.clientSecretHash).toBe(sha256(rotated.body.clientSecret));
    });

    it('deletes, with audit and activity', async () => {
      await f.http.delete(`${f.base}/developer/oauth-apps/${appId}`).set(f.as(admin.token)).expect(200);
      await f.http.get(`${f.base}/developer/oauth-apps/${appId}`).set(f.as(admin.token)).expect(404);
      await f.flush();
      const audits = f.db.tables.auditLog.filter((a) => a.entityId === appId);
      expect(audits.map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'UPDATE', 'DELETE']);
      expect(audits[2]!.changedFields).toEqual(['fingerprint']);
      expect(JSON.stringify(audits)).not.toContain(clientSecret);
      const actions = f.db.tables.activityLog.filter((a) => a.targetId === appId).map((a) => a.action);
      expect(actions).toEqual(['oauth_app.created', 'oauth_app.updated', 'oauth_app.secret_rotated', 'oauth_app.deleted']);
      const tokenActivity = f.db.tables.activityLog.filter((a) => a.targetId === tokenId).map((a) => a.action);
      expect(tokenActivity).toEqual(expect.arrayContaining(['personal_token.created', 'personal_token.revoked']));
    });
  });

  it('counts resources in the overview', async () => {
    const res = await f.http.get(`${f.base}/developer/overview`).set(f.as(f.owner.token)).expect(200);
    expect(res.body.counts).toMatchObject({ apiKeys: 1, personalTokens: 1, oauthApps: 0, webhooks: 0, requests24h: 2 });
  });
});
