import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { generateApiKey } from '#app/utils/api-keys/api-key-format.js';

/**
 * Departments end to end, and through them the Foundation core every module relies on:
 * RBAC (base roles, custom roles, overrides), audit records, the activity log fed by domain
 * events, organization API keys and the access policy.
 */
describe('Departments (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let deptId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    manager = await f.member('manager@example.com', 'ADMIN');
    viewer = await f.member('viewer@example.com', 'MEMBER');
  });

  afterAll(async () => {
    await f?.close();
  });

  it('creates a department with a head who becomes a member', async () => {
    const res = await f.http
      .post(`${f.base}/departments`)
      .set(f.as(f.owner.token))
      .send({ name: '  Customer Success ', description: 'Keeps customers happy', headUserId: manager.userId })
      .expect(201);
    deptId = res.body.id;
    expect(res.body).toMatchObject({
      name: 'Customer Success',
      head: { id: manager.userId, email: 'manager@example.com' },
      memberCount: 1,
      teamCount: 0,
    });
  });

  it('rejects duplicate names and heads who are not members', async () => {
    await f.http
      .post(`${f.base}/departments`)
      .set(f.as(f.owner.token))
      .send({ name: 'Customer Success' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('DEPARTMENT_EXISTS'));
    const outsider = await f.signUp('outsider@example.com');
    await f.http
      .post(`${f.base}/departments`)
      .set(f.as(f.owner.token))
      .send({ name: 'Sales', headUserId: outsider.userId })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('MEMBER_NOT_FOUND'));
  });

  it('lists with search, sort and pagination', async () => {
    for (const name of ['Engineering', 'Finance', 'Marketing']) {
      await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name }).expect(201);
    }
    const page = await f.http.get(`${f.base}/departments?pageSize=2&page=1`).set(f.as(manager.token)).expect(200);
    expect(page.body).toMatchObject({ total: 4, page: 1, pageSize: 2, pageCount: 2 });
    expect(page.body.items.map((d: { name: string }) => d.name)).toEqual(['Customer Success', 'Engineering']);

    const search = await f.http.get(`${f.base}/departments?search=fin`).set(f.as(manager.token)).expect(200);
    expect(search.body.items.map((d: { name: string }) => d.name)).toEqual(['Finance']);

    const desc = await f.http.get(`${f.base}/departments?sort=name&order=desc&pageSize=1`).set(f.as(manager.token)).expect(200);
    expect(desc.body.items[0].name).toBe('Marketing');
  });

  it('replaces members, always keeping the head', async () => {
    await f.http.put(`${f.base}/departments/${deptId}/members`).set(f.as(viewer.token)).send({ userIds: [viewer.userId] }).expect(403);
    const res = await f.http
      .put(`${f.base}/departments/${deptId}/members`)
      .set(f.as(f.owner.token))
      .send({ userIds: [viewer.userId] })
      .expect(200);
    expect(res.body.members.map((m: { email: string }) => m.email).sort()).toEqual(['manager@example.com', 'viewer@example.com']);
    expect(res.body.memberCount).toBe(2);
  });

  it('enforces permissions: employees have no department access, admins and owners read, create, update and delete', async () => {
    await f.http.get(`${f.base}/departments/${deptId}`).set(f.as(viewer.token)).expect(403);
    await f.http.get(`${f.base}/departments`).set(f.as(viewer.token)).expect(403);
    await f.http.get(`${f.base}/departments/${deptId}`).set(f.as(manager.token)).expect(200);
    await f.http.post(`${f.base}/departments`).set(f.as(viewer.token)).send({ name: 'Nope' }).expect(403);
    await f.http.patch(`${f.base}/departments/${deptId}`).set(f.as(viewer.token)).send({ description: 'Nope' }).expect(403);
    await f.http.patch(`${f.base}/departments/${deptId}`).set(f.as(manager.token)).send({ description: 'Updated' }).expect(200);
    await f.http.delete(`${f.base}/departments/${deptId}`).set(f.as(viewer.token)).expect(403);
  });

  it('honours custom roles and per-user overrides (cache invalidated on change)', async () => {
    const role = await f.db.role.create({
      data: { organizationId: f.orgId, key: 'org-designer', name: 'Org designer', permissions: ['department:read', 'department:create'] },
    });
    await f.db.userRole.create({ data: { organizationId: f.orgId, userId: viewer.userId, roleId: role.id } });
    const app = f.app.get((await import('#app/services/rbac/permission-resolver.service.js')).PermissionResolver);
    await app.invalidate(f.orgId);
    await f.http.post(`${f.base}/departments`).set(f.as(viewer.token)).send({ name: 'Design' }).expect(201);
    // The custom role is the employee's only source of department:read; a DENY override beats it.
    await f.http.get(`${f.base}/departments`).set(f.as(viewer.token)).expect(200);

    await f.db.userPermission.create({
      data: { organizationId: f.orgId, userId: viewer.userId, permission: 'department:read', effect: 'DENY' },
    });
    await app.invalidate(f.orgId);
    await f.http.get(`${f.base}/departments`).set(f.as(viewer.token)).expect(403);
  });

  it('writes audit records with old and new values, and activity entries from events', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.entityId === deptId);
    expect(audits.map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'UPDATE']);
    const update = audits.find((a) => a.action === 'UPDATE' && a.changedFields.includes('description'))!;
    expect(update).toMatchObject({
      organizationId: f.orgId,
      module: 'departments',
      actorUserId: manager.userId,
      actorLabel: 'manager@example.com',
      oldValue: { description: 'Keeps customers happy' },
      newValue: { description: 'Updated' },
    });
    expect(update.requestId).toBeTruthy();

    const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId && a.targetId === deptId);
    expect(activity.map((a) => a.description)).toEqual(
      expect.arrayContaining(['created department "Customer Success"', 'changed the members of department "Customer Success"']),
    );
    // Sign-ins are account-level activity (no organization).
    expect(f.db.tables.activityLog.some((a) => a.action === 'auth.login' && a.actorUserId === f.owner.userId)).toBe(true);
  });

  it('accepts organization API keys within their scopes and records usage', async () => {
    const { key, prefix, hash } = generateApiKey();
    const row = await f.db.apiKey.create({
      data: { organizationId: f.orgId, name: 'CI', prefix, keyHash: hash, scopes: ['department:read'] },
    });
    const res = await f.http.get(`${f.base}/departments`).set('x-api-key', key).expect(200);
    expect(res.body.total).toBeGreaterThan(0);
    await f.http.post(`${f.base}/departments`).set('x-api-key', key).send({ name: 'Bots' }).expect(403)
      .expect(({ body }) => expect(body.code).toBe('API_KEY_SCOPE_MISSING'));
    await f.http.get(`${f.base}/departments`).set('x-api-key', 'wnk_' + 'x'.repeat(43)).expect(401);
    await f.flush();
    expect(f.db.tables.apiRequestLog.filter((l) => l.apiKeyId === row.id).map((l) => l.statusCode)).toEqual([200, 403]);
    expect(f.db.tables.apiKey.find((k) => k.id === row.id)!.usageCount).toBe(2);
  });

  it('applies the organization access policy (blocked IPs)', async () => {
    await f.db.blockedIp.create({ data: { organizationId: f.orgId, cidr: '0.0.0.0/0' } });
    await f.db.blockedIp.create({ data: { organizationId: f.orgId, cidr: '::/0' } });
    const policy = f.app.get((await import('#app/services/security/access-policy.service.js')).AccessPolicyService);
    await policy.invalidate(f.orgId);
    await f.http.get(`${f.base}/departments`).set(f.as(f.owner.token)).expect(403)
      .expect(({ body }) => expect(body.code).toBe('IP_BLOCKED'));
    f.db.tables.blockedIp.length = 0;
    await policy.invalidate(f.orgId);
  });

  it('deletes a department, detaching (not deleting) its members', async () => {
    await f.http.delete(`${f.base}/departments/${deptId}`).set(f.as(f.owner.token)).expect(200);
    await f.http.get(`${f.base}/departments/${deptId}`).set(f.as(f.owner.token)).expect(404);
    expect(f.db.tables.membership.find((m) => m.userId === manager.userId)!.departmentId).toBeNull();
  });
});
