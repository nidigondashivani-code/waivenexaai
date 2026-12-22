import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { PERMISSION_CATALOG } from '#app/constants/rbac.js';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

type Entry = { key: string; system: boolean; granted: boolean; sources: string[]; roles: string[] };

describe('Permissions (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let employee: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let permId = '';
  let roleId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    employee = await f.member('employee@example.com', 'MEMBER');
    viewer = await f.member('viewer@example.com', 'MEMBER');
    // Employees no longer read roles or the member directory by default: the read-only viewer is granted exactly that.
    for (const permission of ['role:read', 'member:read']) {
      await f.http.put(`${f.base}/permissions/users/${viewer.userId}/overrides`).set(f.as(f.owner.token)).send({ permission, effect: 'ALLOW' }).expect(200);
    }
  });

  afterAll(async () => {
    await f?.close();
  });

  it('returns the system catalog grouped by module', async () => {
    const res = await f.http.get(`${f.base}/permissions`).set(f.as(viewer.token)).expect(200);
    expect(res.body).toMatchObject({ total: PERMISSION_CATALOG.length, systemCount: PERMISSION_CATALOG.length, customCount: 0 });
    const teams = res.body.groups.find((g: { module: string }) => g.module === 'Teams');
    expect(teams.permissions.map((p: { key: string }) => p.key)).toEqual(['team:read', 'team:create', 'team:update', 'team:delete']);
    expect(teams.permissions[0]).toMatchObject({ system: true, action: 'read', id: null });
  });

  it('creates custom permissions (valid keys only, no system-key collisions)', async () => {
    const res = await f.http
      .post(`${f.base}/permissions/custom`)
      .set(f.as(admin.token))
      .send({ key: ' CRM:Read ', name: 'View CRM', module: 'CRM', description: 'See contacts' })
      .expect(201);
    permId = res.body.id;
    expect(res.body).toMatchObject({ key: 'crm:read', name: 'View CRM', module: 'CRM', roleCount: 0 });

    await f.http
      .post(`${f.base}/permissions/custom`)
      .set(f.as(admin.token))
      .send({ key: 'crm:read', name: 'Again', module: 'CRM' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('PERMISSION_EXISTS'));
    await f.http
      .post(`${f.base}/permissions/custom`)
      .set(f.as(admin.token))
      .send({ key: 'team:read', name: 'Shadow', module: 'Teams' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('PERMISSION_RESERVED'));
    await f.http.post(`${f.base}/permissions/custom`).set(f.as(admin.token)).send({ key: 'crm', name: 'Bad', module: 'CRM' }).expect(400);
    await f.http.post(`${f.base}/permissions/custom`).set(f.as(admin.token)).send({ key: 'reports:approve', name: 'Approve reports', module: 'Teams' }).expect(201);

    const catalog = await f.http.get(`${f.base}/permissions`).set(f.as(viewer.token)).expect(200);
    expect(catalog.body.customCount).toBe(2);
    const groups = catalog.body.groups.map((g: { module: string }) => g.module);
    expect(groups[groups.length - 1]).toBe('CRM');
    const teams = catalog.body.groups.find((g: { module: string }) => g.module === 'Teams');
    expect(teams.permissions.at(-1)).toMatchObject({ key: 'reports:approve', system: false });
  });

  it('updates a custom permission but never its key', async () => {
    const res = await f.http.patch(`${f.base}/permissions/custom/${permId}`).set(f.as(admin.token)).send({ name: 'Read CRM', key: 'crm:write' }).expect(400);
    expect(res.body.code).toBeDefined();
    const ok = await f.http.patch(`${f.base}/permissions/custom/${permId}`).set(f.as(admin.token)).send({ name: 'Read CRM' }).expect(200);
    expect(ok.body).toMatchObject({ key: 'crm:read', name: 'Read CRM' });
  });

  it('returns the roles × permissions matrix and bulk-updates custom roles only', async () => {
    const role = await f.http.post(`${f.base}/roles`).set(f.as(admin.token)).send({ name: 'Sales', permissions: ['crm:read'] }).expect(201);
    roleId = role.body.id;

    const m = await f.http.get(`${f.base}/permissions/matrix`).set(f.as(viewer.token)).expect(200);
    expect(m.body.roles.map((r: { key: string }) => r.key)).toEqual(['OWNER', 'MEMBER', 'sales']);
    expect(m.body.roles[0]).toMatchObject({ system: true, editable: false });
    expect(m.body.roles[2]).toMatchObject({ id: roleId, editable: true, permissions: ['crm:read'] });

    const updated = await f.http
      .put(`${f.base}/permissions/matrix`)
      .set(f.as(admin.token))
      .send({
        changes: [
          { roleId, permission: 'member:export', granted: true },
          { roleId, permission: 'team:create', granted: true },
          { roleId, permission: 'crm:read', granted: false },
        ],
      })
      .expect(200);
    expect(updated.body.roles.find((r: { id: string }) => r.id === roleId).permissions).toEqual(['member:export', 'team:create']);

    await f.http
      .put(`${f.base}/permissions/matrix`)
      .set(f.as(admin.token))
      .send({ changes: [{ roleId, permission: 'billing:manage', granted: true }] })
      .expect(403)
      .expect(({ body }) => expect(body.code).toBe('PERMISSION_ESCALATION'));
    await f.http
      .put(`${f.base}/permissions/matrix`)
      .set(f.as(admin.token))
      .send({ changes: [{ roleId, permission: 'nope:nope', granted: true }] })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('UNKNOWN_PERMISSION'));
    await f.http
      .put(`${f.base}/permissions/matrix`)
      .set(f.as(admin.token))
      .send({ changes: [{ roleId: '00000000-0000-4000-8000-000000000000', permission: 'team:read', granted: true }] })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('ROLE_NOT_FOUND'));
    await f.http.put(`${f.base}/permissions/matrix`).set(f.as(viewer.token)).send({ changes: [{ roleId, permission: 'team:read', granted: true }] }).expect(403);
  });

  it("shows a member's effective permissions with their sources", async () => {
    await f.http.post(`${f.base}/roles/${roleId}/members`).set(f.as(admin.token)).send({ userIds: [employee.userId] }).expect(201);
    const res = await f.http.get(`${f.base}/permissions/users/${employee.userId}`).set(f.as(viewer.token)).expect(200);
    expect(res.body).toMatchObject({ role: 'MEMBER', roleName: 'Employee', restrictable: true, customRoles: [{ id: roleId, name: 'Sales' }], overrides: [] });
    const by = (k: string) => res.body.permissions.find((p: Entry) => p.key === k) as Entry;
    expect(by('org:read')).toMatchObject({ granted: true, sources: ['BASE_ROLE'] });
    expect(by('team:read')).toMatchObject({ granted: false, sources: [] });
    expect(by('team:create')).toMatchObject({ granted: true, sources: ['CUSTOM_ROLE'], roles: ['Sales'] });
    expect(by('team:delete')).toMatchObject({ granted: false, sources: [] });
    expect(by('crm:read')).toMatchObject({ granted: false, system: false });
    await f.http.get(`${f.base}/permissions/users/00000000-0000-4000-8000-000000000000`).set(f.as(viewer.token)).expect(404);
  });

  it('sets and removes ALLOW / DENY overrides, effective immediately', async () => {
    const allow = await f.http
      .put(`${f.base}/permissions/users/${employee.userId}/overrides`)
      .set(f.as(admin.token))
      .send({ permission: 'crm:read', effect: 'ALLOW' })
      .expect(200);
    expect(allow.body.permissions.find((p: Entry) => p.key === 'crm:read')).toMatchObject({ granted: true, sources: ['ALLOW'] });

    const deny = await f.http
      .put(`${f.base}/permissions/users/${employee.userId}/overrides`)
      .set(f.as(admin.token))
      .send({ permission: 'team:create', effect: 'DENY' })
      .expect(200);
    expect(deny.body.permissions.find((p: Entry) => p.key === 'team:create')).toMatchObject({ granted: false, sources: ['CUSTOM_ROLE', 'DENY'] });
    expect(deny.body.overrides.map((o: { permission: string; effect: string }) => `${o.effect}:${o.permission}`)).toEqual(['ALLOW:crm:read', 'DENY:team:create']);
    await f.http.post(`${f.base}/teams`).set(f.as(employee.token)).send({ name: 'Denied' }).expect(403);

    // Flip an existing override.
    await f.http
      .put(`${f.base}/permissions/users/${employee.userId}/overrides`)
      .set(f.as(admin.token))
      .send({ permission: 'team:create', effect: 'ALLOW' })
      .expect(200);
    await f.http.post(`${f.base}/teams`).set(f.as(employee.token)).send({ name: 'Allowed' }).expect(201);

    const removed = await f.http
      .delete(`${f.base}/permissions/users/${employee.userId}/overrides?permission=team:create`)
      .set(f.as(admin.token))
      .expect(200);
    expect(removed.body.overrides).toHaveLength(1);
    await f.http.delete(`${f.base}/permissions/users/${employee.userId}/overrides?permission=team:create`).set(f.as(admin.token)).expect(404);
  });

  it('guards overrides: owner is never restricted, no escalation, hierarchy, known keys only', async () => {
    await f.http
      .put(`${f.base}/permissions/users/${f.owner.userId}/overrides`)
      .set(f.as(admin.token))
      .send({ permission: 'org:read', effect: 'DENY' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('OWNER_NOT_RESTRICTABLE'));
    await f.http
      .put(`${f.base}/permissions/users/${employee.userId}/overrides`)
      .set(f.as(admin.token))
      .send({ permission: 'billing:manage', effect: 'ALLOW' })
      .expect(403)
      .expect(({ body }) => expect(body.code).toBe('PERMISSION_ESCALATION'));
    await f.http
      .put(`${f.base}/permissions/users/${employee.userId}/overrides`)
      .set(f.as(admin.token))
      .send({ permission: 'ghost:read', effect: 'ALLOW' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('UNKNOWN_PERMISSION'));
    // A custom role granting member:update-role lets the employee manage overrides, but not of an admin.
    const r = await f.http.post(`${f.base}/roles`).set(f.as(f.owner.token)).send({ name: 'Access managers', permissions: ['member:update-role'] }).expect(201);
    await f.http.post(`${f.base}/roles/${r.body.id}/members`).set(f.as(f.owner.token)).send({ userIds: [employee.userId] }).expect(201);
    await f.http
      .put(`${f.base}/permissions/users/${admin.userId}/overrides`)
      .set(f.as(employee.token))
      .send({ permission: 'team:read', effect: 'DENY' })
      .expect(403)
      .expect(({ body }) => expect(body.code).toBe('ROLE_HIERARCHY'));
    await f.http
      .put(`${f.base}/permissions/users/${employee.userId}/overrides`)
      .set(f.as(viewer.token))
      .send({ permission: 'team:read', effect: 'DENY' })
      .expect(403)
      .expect(({ body }) => expect(body.code).toBe('INSUFFICIENT_PERMISSIONS'));
  });

  it('enforces permissions on custom permission CRUD', async () => {
    await f.http.post(`${f.base}/permissions/custom`).set(f.as(viewer.token)).send({ key: 'x:read', name: 'Nope', module: 'X' }).expect(403);
    await f.http.patch(`${f.base}/permissions/custom/${permId}`).set(f.as(viewer.token)).send({ name: 'Nope' }).expect(403);
    await f.http.delete(`${f.base}/permissions/custom/${permId}`).set(f.as(viewer.token)).expect(403);
    await f.http.get(`${f.base}/permissions/custom`).set(f.as(viewer.token)).expect(200);
    // Reading needs role:read, which the Employee base role does not carry.
    const plain = await f.member('plain@example.com', 'MEMBER');
    await f.http.get(`${f.base}/permissions`).set(f.as(plain.token)).expect(403);
    await f.http.get(`${f.base}/permissions/custom`).set(f.as(plain.token)).expect(403);
    await f.http.get(`${f.base}/permissions/matrix`).set(f.as(plain.token)).expect(403);
    await f.http.get(`${f.base}/permissions/users/${employee.userId}`).set(f.as(plain.token)).expect(403);
  });

  it('deletes a custom permission, removing it from roles and overrides', async () => {
    await f.http.put(`${f.base}/permissions/matrix`).set(f.as(admin.token)).send({ changes: [{ roleId, permission: 'crm:read', granted: true }] }).expect(200);
    const list = await f.http.get(`${f.base}/permissions/custom`).set(f.as(viewer.token)).expect(200);
    expect(list.body.items.find((p: { id: string }) => p.id === permId).roleCount).toBe(1);

    await f.http.delete(`${f.base}/permissions/custom/${permId}`).set(f.as(admin.token)).expect(200);
    expect(f.db.tables.role.find((r) => r.id === roleId)!.permissions).not.toContain('crm:read');
    expect(f.db.tables.userPermission.some((o) => o.permission === 'crm:read')).toBe(false);
    const eff = await f.http.get(`${f.base}/permissions/users/${employee.userId}`).set(f.as(viewer.token)).expect(200);
    expect(eff.body.permissions.some((p: Entry) => p.key === 'crm:read')).toBe(false);
  });

  it('writes audit records and activity entries', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.module === 'permissions');
    expect(audits.filter((a) => a.entityId === permId).map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'DELETE']);
    expect(audits.some((a) => a.entityType === 'UserPermission' && a.action === 'CREATE')).toBe(true);
    const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId).map((a) => a.description);
    expect(activity).toEqual(
      expect.arrayContaining([
        'created permission crm:read',
        'deleted permission crm:read',
        'allowed crm:read for employee@example.com',
        'denied team:create for employee@example.com',
        'removed the team:create override of employee@example.com',
        'updated role "Sales"',
      ]),
    );
  });
});
