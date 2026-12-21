import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

/** Activity logs and audit logs: listing, filters, detail, CSV export, RBAC and tenant isolation. */
describe('Activity & audit logs (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let deptId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    manager = await f.member('manager@example.com', 'ADMIN');
    viewer = await f.member('viewer@example.com', 'MEMBER');
    const dept = await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name: 'Support', description: 'Tier 1' }).expect(201);
    deptId = dept.body.id;
    await f.http.patch(`${f.base}/departments/${deptId}`).set(f.as(admin.token)).send({ description: 'Tier 1 and 2' }).expect(200);
    await f.http.post(`${f.base}/departments`).set(f.as(admin.token)).send({ name: 'Finance' }).expect(201);
    // Another organization's records never leak in.
    const other = await f.signUp('other-owner@example.com');
    const org2 = await f.http.post('/api/v1/organizations').set(f.as(other.token)).send({ name: 'Globex' }).expect(201);
    await f.http.post(`/api/v1/organizations/${org2.body.id}/departments`).set(f.as(other.token)).send({ name: 'Secret dept' }).expect(201);
    await f.flush();
  });

  afterAll(async () => {
    await f?.close();
  });

  describe('activity', () => {
    it('lists the organization timeline including members’ sign-ins, newest first', async () => {
      const res = await f.http.get(`${f.base}/activity?pageSize=100`).set(f.as(f.owner.token)).expect(200);
      expect(res.body).toMatchObject({ page: 1, pageSize: 100 });
      const actions = res.body.items.map((i: { action: string }) => i.action);
      expect(actions).toEqual(expect.arrayContaining(['department.created', 'department.updated', 'auth.login']));
      expect(res.body.items.some((i: { description: string }) => i.description.includes('Secret dept'))).toBe(false);
      expect(res.body.items.some((i: { actor: { user: { email: string } | null } }) => i.actor.user?.email === 'other-owner@example.com')).toBe(false);
      const times = res.body.items.map((i: { createdAt: string }) => new Date(i.createdAt).getTime());
      expect([...times].sort((a, b) => b - a)).toEqual(times);
      const created = res.body.items.find((i: { description: string }) => i.description === 'created department "Support"');
      expect(created).toMatchObject({
        category: 'USER',
        description: 'created department "Support"',
        actor: { type: 'user', user: { id: f.owner.userId, email: 'owner@example.com' } },
        target: { type: 'department', id: deptId },
        scope: 'organization',
      });
      const login = res.body.items.find((i: { action: string }) => i.action === 'auth.login');
      expect(login).toMatchObject({ category: 'AUTH', scope: 'account' });
    });

    it('filters by category, action (exact or prefix), actor, target, search and date range', async () => {
      const get = (qs: string) => f.http.get(`${f.base}/activity?pageSize=100&${qs}`).set(f.as(f.owner.token)).expect(200);
      const auth = await get('category=AUTH');
      expect(auth.body.items.length).toBeGreaterThan(0);
      expect(auth.body.items.every((i: { category: string }) => i.category === 'AUTH')).toBe(true);

      const prefix = await get('action=department.');
      expect(prefix.body.items.map((i: { action: string }) => i.action).sort()).toEqual(['department.created', 'department.created', 'department.updated']);
      const exact = await get('action=department.updated');
      expect(exact.body.total).toBe(1);

      const byAdmin = await get(`actorUserId=${admin.userId}&action=department.`);
      expect(byAdmin.body.items.map((i: { action: string }) => i.action).sort()).toEqual(['department.created', 'department.updated']);

      const target = await get(`targetId=${deptId}`);
      expect(target.body.total).toBe(2);

      const search = await get('search=finance');
      expect(search.body.items.map((i: { description: string }) => i.description)).toEqual(['created department "Finance"']);

      const future = await get(`from=${new Date(Date.now() + 86_400_000).toISOString()}`);
      expect(future.body.total).toBe(0);
      const today = new Date().toISOString().slice(0, 10);
      const day = await get(`from=${today}&to=${today}&action=department.updated`);
      expect(day.body.total).toBe(1);

      await f.http.get(`${f.base}/activity?from=2026-02-01&to=2026-01-01`).set(f.as(f.owner.token)).expect(400)
        .expect(({ body }) => expect(body.code).toBe('INVALID_DATE_RANGE'));
      await f.http.get(`${f.base}/activity?category=NOPE`).set(f.as(f.owner.token)).expect(400);
    });

    it('returns one entry with metadata, 404 for another organization’s entry', async () => {
      const list = await f.http.get(`${f.base}/activity?action=department.updated`).set(f.as(f.owner.token)).expect(200);
      const id = list.body.items[0].id;
      const res = await f.http.get(`${f.base}/activity/${id}`).set(f.as(manager.token)).expect(200);
      expect(res.body).toMatchObject({ id, action: 'department.updated', metadata: { id: deptId, name: 'Support' } });
      const foreign = f.db.tables.activityLog.find((a) => a.description === 'created department "Secret dept"')!;
      await f.http.get(`${f.base}/activity/${foreign.id}`).set(f.as(f.owner.token)).expect(404)
        .expect(({ body }) => expect(body.code).toBe('ACTIVITY_NOT_FOUND'));
    });

    it('exposes filter facets', async () => {
      const res = await f.http.get(`${f.base}/activity/facets`).set(f.as(manager.token)).expect(200);
      expect(res.body.categories.map((c: { value: string }) => c.value)).toEqual(['AUTH', 'USER', 'ORGANIZATION', 'API', 'SYSTEM', 'SECURITY']);
      expect(res.body.actions).toEqual(expect.arrayContaining([expect.objectContaining({ value: 'department.created', group: 'Departments' })]));
    });

    it('exports CSV (admins) and records the export', async () => {
      const res = await f.http.get(`${f.base}/activity/export?action=department.`).set(f.as(admin.token)).expect(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toMatch(/attachment; filename="activity-\d{4}-\d{2}-\d{2}\.csv"/);
      const lines = res.text.replace(/^\uFEFF/, '').trim().split('\r\n');
      expect(lines[0]).toBe('Time (UTC),Category,Action,Actor,Actor email,Description,Target type,Target id,IP,Browser');
      expect(lines).toHaveLength(4);
      expect(res.text).toContain('"created department ""Support"""');
      await f.flush();
      expect(f.db.tables.activityLog.some((a) => a.action === 'activity.exported' && a.organizationId === f.orgId && a.actorUserId === admin.userId)).toBe(true);
    });

    it('enforces activity:read / activity:export', async () => {
      await f.http.get(`${f.base}/activity`).set(f.as(viewer.token)).expect(403);
      await f.http.get(`${f.base}/activity`).set(f.as(manager.token)).expect(200);
      await f.http.get(`${f.base}/activity/export`).set(f.as(viewer.token)).expect(403);
      await f.http.get(`${f.base}/activity/export`).set(f.as(manager.token)).expect(200);
      await f.http.get(`${f.base}/activity`).expect(401);
    });
  });

  describe('audit', () => {
    it('lists changes with filters', async () => {
      const all = await f.http.get(`${f.base}/audit?module=departments`).set(f.as(f.owner.token)).expect(200);
      expect(all.body.total).toBe(3);
      expect(all.body.items.every((i: { module: string }) => i.module === 'departments')).toBe(true);

      const updates = await f.http.get(`${f.base}/audit?action=UPDATE&entityId=${deptId}`).set(f.as(f.owner.token)).expect(200);
      expect(updates.body.items).toHaveLength(1);
      expect(updates.body.items[0]).toMatchObject({
        action: 'UPDATE',
        entityType: 'Department',
        entityId: deptId,
        changedFields: ['description'],
        actor: { type: 'user', user: { id: admin.userId }, label: 'admin@example.com' },
      });
      expect(updates.body.items[0].requestId).toBeTruthy();
      expect(updates.body.items[0]).not.toHaveProperty('oldValue');

      const byOwner = await f.http.get(`${f.base}/audit?actorUserId=${f.owner.userId}&entityType=Department`).set(f.as(f.owner.token)).expect(200);
      expect(byOwner.body.items.map((i: { action: string }) => i.action)).toEqual(['CREATE']);

      const searched = await f.http.get(`${f.base}/audit?search=description`).set(f.as(f.owner.token)).expect(200);
      expect(searched.body.items.every((i: { changedFields: string[] }) => i.changedFields.includes('description'))).toBe(true);
      const byRequest = await f.http.get(`${f.base}/audit?search=${updates.body.items[0].requestId}`).set(f.as(f.owner.token)).expect(200);
      expect(byRequest.body.items.map((i: { id: string }) => i.id)).toEqual([updates.body.items[0].id]);

      const none = await f.http.get(`${f.base}/audit?to=2000-01-01`).set(f.as(f.owner.token)).expect(200);
      expect(none.body.total).toBe(0);
      await f.http.get(`${f.base}/audit?action=PATCH`).set(f.as(f.owner.token)).expect(400);
    });

    it('returns the old and new values of one change', async () => {
      const row = f.db.tables.auditLog.find((a) => a.entityId === deptId && a.action === 'UPDATE')!;
      const res = await f.http.get(`${f.base}/audit/${row.id}`).set(f.as(admin.token)).expect(200);
      expect(res.body).toMatchObject({
        oldValue: { description: 'Tier 1' },
        newValue: { description: 'Tier 1 and 2' },
        changedFields: ['description'],
        module: 'departments',
      });
      const foreign = f.db.tables.auditLog.find((a) => a.organizationId !== f.orgId)!;
      await f.http.get(`${f.base}/audit/${foreign.id}`).set(f.as(f.owner.token)).expect(404)
        .expect(({ body }) => expect(body.code).toBe('AUDIT_NOT_FOUND'));
    });

    it('exposes the modules and entity types present', async () => {
      const res = await f.http.get(`${f.base}/audit/facets`).set(f.as(f.owner.token)).expect(200);
      expect(res.body.modules).toContain('departments');
      expect(res.body.entityTypes).toContain('Department');
      expect(res.body.actions).toEqual(['CREATE', 'UPDATE', 'DELETE']);
    });

    it('exports CSV with old and new values', async () => {
      const res = await f.http.get(`${f.base}/audit/export?action=UPDATE`).set(f.as(f.owner.token)).expect(200);
      const lines = res.text.replace(/^\uFEFF/, '').trim().split('\r\n');
      expect(lines[0]).toContain('Old value,New value');
      expect(lines).toHaveLength(2);
      expect(lines[1]).toContain('"{""description"":""Tier 1""}"');
      await f.flush();
      expect(f.db.tables.activityLog.some((a) => a.action === 'audit.exported' && a.category === 'SECURITY')).toBe(true);
    });

    it('enforces audit:read / audit:export', async () => {
      await f.http.get(`${f.base}/audit`).set(f.as(viewer.token)).expect(403);
      await f.http.get(`${f.base}/audit/export`).set(f.as(viewer.token)).expect(403);
      await f.http.get(`${f.base}/audit`).set(f.as(admin.token)).expect(200);
      await f.http.get(`${f.base}/audit/export`).set(f.as(admin.token)).expect(200);
    });
  });
});
