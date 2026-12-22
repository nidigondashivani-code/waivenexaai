import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { generateApiKey } from '#app/utils/api-keys/api-key-format.js';

interface Result {
  type: string;
  id: string;
  title: string;
  subtitle: string | null;
  href: string;
}

/** Global search: every record type, permission filtering, tenant isolation, limits and validation. */
describe('Global search (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    f = await createFoundationApp();
    viewer = await f.member('nova.viewer@example.com', 'MEMBER');
    manager = await f.member('manager@example.com', 'ADMIN');
    await f.db.user.update({ where: { id: viewer.userId }, data: { name: 'Nova Viewer' } });
    const org = f.orgId;
    ids.department = (await f.db.department.create({ data: { organizationId: org, name: 'Nova Research' } })).id;
    ids.team = (await f.db.team.create({ data: { organizationId: org, name: 'Nova Squad' } })).id;
    ids.workspace = (await f.db.workspace.create({ data: { organizationId: org, name: 'Nova Labs', slug: 'nova-labs' } })).id;
    const k = generateApiKey();
    ids.apikey = (await f.db.apiKey.create({ data: { organizationId: org, name: 'Nova integration', prefix: k.prefix, keyHash: k.hash } })).id;
    const pk = generateApiKey();
    await f.db.apiKey.create({ data: { organizationId: org, kind: 'PERSONAL', userId: manager.userId, name: 'Nova personal', prefix: pk.prefix, keyHash: pk.hash } });
    ids.webhook = (
      await f.db.webhook.create({ data: { organizationId: org, url: 'https://hooks.example.com/nova', description: 'Nova CRM sync', secretEnc: 'x', secretPrefix: 'whsec_ab' } })
    ).id;
    ids.integration = (await f.db.integration.create({ data: { organizationId: org, provider: 'nova_chat', status: 'CONNECTED', accountLabel: 'acme.nova' } })).id;
    ids.file = (
      await f.db.storedFile.create({ data: { organizationId: org, name: 'nova-plan.pdf', mimeType: 'application/pdf', size: 2048, storageKey: 'k1', checksum: 'c' } })
    ).id;
    await f.db.storedFile.create({ data: { organizationId: org, name: 'nova-old.pdf', mimeType: 'application/pdf', size: 1, storageKey: 'k2', checksum: 'c', deletedAt: new Date() } });
    ids.role = (await f.db.role.create({ data: { organizationId: org, key: 'nova-lead', name: 'Nova lead', permissions: ['team:read', 'team:update'] } })).id;

    const other = await f.signUp('other@example.com');
    const org2 = await f.http.post('/api/v1/organizations').set(f.as(other.token)).send({ name: 'Globex' }).expect(201);
    await f.db.department.create({ data: { organizationId: org2.body.id, name: 'Nova Elsewhere' } });
  });

  afterAll(async () => {
    await f?.close();
  });

  const search = (token: string, qs: string) => f.http.get(`${f.base}/search?${qs}`).set(f.as(token));

  it('finds every record type for an owner, with deep links', async () => {
    const res = await search(f.owner.token, 'q=nova').expect(200);
    const results = res.body.results as Result[];
    const byType = (t: string) => results.filter((r) => r.type === t);
    expect(byType('user').map((r) => r.id)).toEqual([viewer.userId]);
    expect(byType('user')[0]).toMatchObject({ title: 'Nova Viewer', subtitle: 'nova.viewer@example.com', href: `/dashboard/users?id=${viewer.userId}` });
    expect(byType('department')[0]).toMatchObject({ id: ids.department, title: 'Nova Research', href: `/dashboard/departments?id=${ids.department}` });
    expect(byType('team')[0]).toMatchObject({ id: ids.team, subtitle: '0 members', href: `/dashboard/teams?id=${ids.team}` });
    expect(byType('workspace')[0]).toMatchObject({ id: ids.workspace, subtitle: '/nova-labs', href: `/dashboard/workspaces?id=${ids.workspace}` });
    expect(byType('apikey').map((r) => r.id)).toEqual([ids.apikey]); // never another person's personal token
    expect(byType('apikey')[0].href).toBe(`/dashboard/api-keys?id=${ids.apikey}`);
    expect(byType('webhook')[0]).toMatchObject({ id: ids.webhook, title: 'Nova CRM sync', href: `/dashboard/webhooks?id=${ids.webhook}` });
    expect(byType('integration')[0]).toMatchObject({ id: ids.integration, title: 'Nova Chat', subtitle: 'acme.nova · Connected' });
    expect(byType('file').map((r) => r.id)).toEqual([ids.file]); // deleted files excluded
    expect(byType('file')[0]).toMatchObject({ subtitle: 'application/pdf · 2.0 KB', href: `/dashboard/storage?id=${ids.file}` });
    expect(byType('role')[0]).toMatchObject({ id: ids.role, subtitle: 'Custom role · 2 permissions', href: `/dashboard/roles?id=${ids.role}` });
    expect(results.some((r) => r.title === 'Nova Elsewhere')).toBe(false);
  });

  it('shows a personal token to its owner only', async () => {
    const res = await search(manager.token, 'q=nova&types=apikey').expect(200);
    expect((res.body.results as Result[]).map((r) => r.title).sort()).toEqual(['Nova integration', 'Nova personal']);
  });

  it('filters by the caller’s permissions', async () => {
    // An employee holds none of the directory read permissions by default, so nothing is searchable.
    const bare = await search(viewer.token, 'q=nova').expect(200);
    expect(bare.body.results).toEqual([]);
    // Each record type appears once its read permission is granted; API keys and webhooks stay hidden.
    for (const permission of ['member:read', 'team:read', 'department:read', 'workspace:read', 'integration:read', 'storage:read', 'role:read']) {
      await f.http.put(`${f.base}/permissions/users/${viewer.userId}/overrides`).set(f.as(f.owner.token)).send({ permission, effect: 'ALLOW' }).expect(200);
    }
    const res = await search(viewer.token, 'q=nova').expect(200);
    const types = new Set((res.body.results as Result[]).map((r) => r.type));
    expect([...types].sort()).toEqual(['department', 'file', 'integration', 'role', 'team', 'user', 'workspace']);
  });

  it('supports types and limit', async () => {
    const res = await search(f.owner.token, 'q=nova&types=department,team').expect(200);
    expect((res.body.results as Result[]).map((r) => r.type).sort()).toEqual(['department', 'team']);
    for (let i = 0; i < 4; i++) await f.db.department.create({ data: { organizationId: f.orgId, name: `Nova ${i}` } });
    const limited = await search(f.owner.token, 'q=nova&types=department&limit=3').expect(200);
    expect(limited.body.results).toHaveLength(3);
    const dflt = await search(f.owner.token, 'q=nova&types=department').expect(200);
    expect(dflt.body.results).toHaveLength(5);
  });

  it('matches API keys by prefix and users by email', async () => {
    const key = f.db.tables.apiKey.find((k) => k.id === ids.apikey)!;
    const res = await search(f.owner.token, `q=${encodeURIComponent(key.prefix)}&types=apikey`).expect(200);
    expect(res.body.results[0].id).toBe(ids.apikey);
    const byEmail = await search(f.owner.token, 'q=manager@&types=user').expect(200);
    expect(byEmail.body.results[0].id).toBe(manager.userId);
  });

  it('validates the query', async () => {
    await search(f.owner.token, 'q=n').expect(400);
    await search(f.owner.token, 'q=%20%20n%20').expect(400);
    await search(f.owner.token, '').expect(400);
    await search(f.owner.token, 'q=nova&types=invoice').expect(400);
    await f.http.get(`${f.base}/search?q=nova`).expect(401);
    const outsider = await f.signUp('outsider@example.com');
    await search(outsider.token, 'q=nova').expect(403);
  });
});
