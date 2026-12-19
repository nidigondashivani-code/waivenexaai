import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

describe('Roles (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let employee: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let roleId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    manager = await f.member('manager@example.com', 'MANAGER');
    employee = await f.member('employee@example.com', 'MEMBER');
    viewer = await f.member('viewer@example.com', 'VIEWER');
  });

  afterAll(async () => {
    await f?.close();
  });

  it('lists the read-only system roles with their permissions and member counts', async () => {
    const res = await f.http.get(`${f.base}/roles`).set(f.as(viewer.token)).expect(200);
    expect(res.body.system.map((r: { key: string; name: string }) => [r.key, r.name])).toEqual([
      ['OWNER', 'Owner'],
      ['ADMIN', 'Organization Admin'],
      ['MANAGER', 'Manager'],
      ['MEMBER', 'Employee'],
      ['VIEWER', 'Viewer'],
    ]);
    const owner = res.body.system[0];
    expect(owner).toMatchObject({ system: true, memberCount: 1 });
    expect(owner.permissions).toContain('org:delete');
    expect(res.body.system.find((r: { key: string }) => r.key === 'VIEWER').permissions).not.toContain('team:create');
    expect(res.body.custom).toEqual([]);

    const sys = await f.http.get(`${f.base}/roles/system/manager`).set(f.as(viewer.token)).expect(200);
    expect(sys.body).toMatchObject({ key: 'MANAGER', memberCount: 1 });
    await f.http.get(`${f.base}/roles/system/god`).set(f.as(viewer.token)).expect(404);

    const members = await f.http.get(`${f.base}/roles/system/ADMIN/members`).set(f.as(viewer.token)).expect(200);
    expect(members.body.items.map((m: { email: string }) => m.email)).toEqual(['admin@example.com']);
  });

  it('creates a custom role with a derived key and validated permissions', async () => {
    const res = await f.http
      .post(`${f.base}/roles`)
      .set(f.as(admin.token))
      .send({ name: 'Support Lead', description: 'Leads support', color: '#16a34a', permissions: ['member:read', 'team:update', 'member:export'] })
      .expect(201);
    roleId = res.body.id;
    expect(res.body).toMatchObject({
      key: 'support-lead',
      name: 'Support Lead',
      color: '#16A34A',
      permissions: ['member:export', 'member:read', 'team:update'],
      memberCount: 0,
      system: false,
    });

    await f.http
      .post(`${f.base}/roles`)
      .set(f.as(admin.token))
      .send({ name: 'support lead' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('ROLE_EXISTS'));
    await f.http
      .post(`${f.base}/roles`)
      .set(f.as(admin.token))
      .send({ name: 'Organization Admin' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('ROLE_EXISTS'));
    await f.http
      .post(`${f.base}/roles`)
      .set(f.as(admin.token))
      .send({ name: 'Bosses', key: 'owner' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('ROLE_KEY_RESERVED'));
    await f.http
      .post(`${f.base}/roles`)
      .set(f.as(admin.token))
      .send({ name: 'Mystery', permissions: ['crm:read'] })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('UNKNOWN_PERMISSION'));
    await f.http.post(`${f.base}/roles`).set(f.as(admin.token)).send({ name: 'Bad', permissions: ['NOT A KEY'] }).expect(400);
  });

  it('blocks privilege escalation: you can only grant what you hold', async () => {
    // ADMIN lacks billing:manage and org:delete.
    await f.http
      .post(`${f.base}/roles`)
      .set(f.as(admin.token))
      .send({ name: 'Billing boss', permissions: ['billing:manage'] })
      .expect(403)
      .expect(({ body }) => {
        expect(body.code).toBe('PERMISSION_ESCALATION');
        expect(body.details.permissions).toEqual(['billing:manage']);
      });
    await f.http
      .patch(`${f.base}/roles/${roleId}`)
      .set(f.as(admin.token))
      .send({ permissions: ['member:read', 'org:delete'] })
      .expect(403);
    // The owner can grant anything.
    await f.http.post(`${f.base}/roles`).set(f.as(f.owner.token)).send({ name: 'Billing boss', permissions: ['billing:manage'] }).expect(201);
  });

  it('updates a custom role (key is immutable)', async () => {
    const res = await f.http
      .patch(`${f.base}/roles/${roleId}`)
      .set(f.as(admin.token))
      .send({ name: 'Support Leads', permissions: ['member:read', 'team:update', 'team:create'] })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'Support Leads', key: 'support-lead', permissions: ['member:read', 'team:create', 'team:update'] });
    await f.http
      .patch(`${f.base}/roles/${roleId}`)
      .set(f.as(admin.token))
      .send({ key: 'other-key' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('ROLE_KEY_IMMUTABLE'));
  });

  it('assigns and unassigns a role, and the grant takes effect immediately', async () => {
    // Employees can't create teams on their own.
    await f.http.post(`${f.base}/teams`).set(f.as(employee.token)).send({ name: 'Before' }).expect(403);

    const res = await f.http
      .post(`${f.base}/roles/${roleId}/members`)
      .set(f.as(admin.token))
      .send({ userIds: [employee.userId, viewer.userId] })
      .expect(201);
    expect(res.body).toMatchObject({ assigned: 2, skipped: 0, role: { memberCount: 2 } });
    const again = await f.http.post(`${f.base}/roles/${roleId}/members`).set(f.as(admin.token)).send({ userIds: [employee.userId] }).expect(201);
    expect(again.body).toMatchObject({ assigned: 0, skipped: 1 });

    await f.http.post(`${f.base}/teams`).set(f.as(employee.token)).send({ name: 'After' }).expect(201);

    const members = await f.http.get(`${f.base}/roles/${roleId}/members?search=employee`).set(f.as(viewer.token)).expect(200);
    expect(members.body).toMatchObject({ total: 1, items: [{ email: 'employee@example.com', role: 'MEMBER', status: 'ACTIVE' }] });

    await f.http.delete(`${f.base}/roles/${roleId}/members/${employee.userId}`).set(f.as(admin.token)).expect(200);
    await f.http.delete(`${f.base}/roles/${roleId}/members/${employee.userId}`).set(f.as(admin.token)).expect(404);
    await f.http.post(`${f.base}/teams`).set(f.as(employee.token)).send({ name: 'Again' }).expect(403);

    const outsider = await f.signUp('outsider@example.com');
    await f.http
      .post(`${f.base}/roles/${roleId}/members`)
      .set(f.as(admin.token))
      .send({ userIds: [outsider.userId] })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('MEMBER_NOT_FOUND'));
  });

  it("can't assign a role holding permissions you lack, or touch someone who outranks you", async () => {
    const boss = (await f.http.get(`${f.base}/roles`).set(f.as(admin.token))).body.custom.find((r: { name: string }) => r.name === 'Billing boss');
    await f.http
      .post(`${f.base}/roles/${boss.id}/members`)
      .set(f.as(admin.token))
      .send({ userIds: [employee.userId] })
      .expect(403)
      .expect(({ body }) => expect(body.code).toBe('PERMISSION_ESCALATION'));
    await f.http
      .post(`${f.base}/roles/${roleId}/members`)
      .set(f.as(admin.token))
      .send({ userIds: [f.owner.userId] })
      .expect(403)
      .expect(({ body }) => expect(body.code).toBe('ROLE_HIERARCHY'));
  });

  it('duplicates a role', async () => {
    const res = await f.http.post(`${f.base}/roles/${roleId}/duplicate`).set(f.as(admin.token)).send({}).expect(201);
    expect(res.body).toMatchObject({ name: 'Support Leads (copy)', key: 'support-leads-copy', permissions: ['member:read', 'team:create', 'team:update'], memberCount: 0 });
    const named = await f.http.post(`${f.base}/roles/${roleId}/duplicate`).set(f.as(admin.token)).send({ name: 'Support EU' }).expect(201);
    expect(named.body.key).toBe('support-eu');
    const second = await f.http.post(`${f.base}/roles/${roleId}/duplicate`).set(f.as(admin.token)).send({}).expect(201);
    expect(second.body.name).toBe('Support Leads (copy 2)');
  });

  it('enforces permissions: viewers/managers read only; member:update-role to assign', async () => {
    await f.http.post(`${f.base}/roles`).set(f.as(manager.token)).send({ name: 'Nope' }).expect(403);
    await f.http.patch(`${f.base}/roles/${roleId}`).set(f.as(viewer.token)).send({ name: 'Nope' }).expect(403);
    await f.http.delete(`${f.base}/roles/${roleId}`).set(f.as(manager.token)).expect(403);
    await f.http.post(`${f.base}/roles/${roleId}/members`).set(f.as(manager.token)).send({ userIds: [employee.userId] }).expect(403);
    await f.http.post(`${f.base}/roles/${roleId}/duplicate`).set(f.as(employee.token)).send({}).expect(403);
  });

  it('writes audit records and activity entries', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.module === 'roles');
    expect(audits.find((a) => a.entityId === roleId && a.action === 'CREATE')).toMatchObject({ entityType: 'Role', actorUserId: admin.userId });
    expect(audits.filter((a) => a.entityType === 'UserRole').map((a) => a.action)).toEqual(['CREATE', 'CREATE', 'DELETE']);
    const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId).map((a) => a.description);
    expect(activity).toEqual(
      expect.arrayContaining([
        'created role "Support Lead"',
        'updated role "Support Leads"',
        'gave employee@example.com the role "Support Leads"',
        'removed the role "Support Leads" from employee@example.com',
      ]),
    );
  });

  it('deletes a role and removes it from its members', async () => {
    await f.http.delete(`${f.base}/roles/${roleId}`).set(f.as(admin.token)).expect(200);
    await f.http.get(`${f.base}/roles/${roleId}`).set(f.as(admin.token)).expect(404);
    expect(f.db.tables.userRole.filter((r) => r.roleId === roleId)).toHaveLength(0);
    // viewer lost team:create with the role
    await f.http.post(`${f.base}/teams`).set(f.as(viewer.token)).send({ name: 'Gone' }).expect(403);
  });
});
