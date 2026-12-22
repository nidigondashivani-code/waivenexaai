import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

/** Workspaces end to end: CRUD, archive/restore, members, settings/preferences, RBAC, audit and activity. */
describe('Workspaces (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let wsId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    manager = await f.member('manager@example.com', 'ADMIN');
    viewer = await f.member('viewer@example.com', 'MEMBER');
  });

  afterAll(async () => {
    await f?.close();
  });

  it('creates a workspace; the creator becomes its admin', async () => {
    const res = await f.http
      .post(`${f.base}/workspaces`)
      .set(f.as(admin.token))
      .send({ name: 'Customer Support', description: 'Tier 1 and 2', color: '#16a34a', icon: '🎧', memberIds: [viewer.userId] })
      .expect(201);
    wsId = res.body.id;
    expect(res.body).toMatchObject({
      organizationId: f.orgId,
      name: 'Customer Support',
      slug: 'customer-support',
      description: 'Tier 1 and 2',
      status: 'ACTIVE',
      memberCount: 2,
      color: '#16A34A',
      icon: '🎧',
      createdById: admin.userId,
    });
    const members = await f.http.get(`${f.base}/workspaces/${wsId}/members`).set(f.as(admin.token)).expect(200);
    expect(members.body.members.map((m: { user: { email: string }; role: string }) => [m.user.email, m.role]).sort()).toEqual([
      ['admin@example.com', 'ADMIN'],
      ['viewer@example.com', 'MEMBER'],
    ]);
  });

  it('validates input and rejects duplicate slugs and non-members', async () => {
    await f.http.post(`${f.base}/workspaces`).set(f.as(admin.token)).send({ name: 'X' }).expect(400);
    await f.http.post(`${f.base}/workspaces`).set(f.as(admin.token)).send({ name: 'Other', slug: 'customer-support' }).expect(409)
      .expect(({ body }) => expect(body.code).toBe('SLUG_TAKEN'));
    const outsider = await f.signUp('outsider@example.com');
    await f.http.post(`${f.base}/workspaces`).set(f.as(admin.token)).send({ name: 'Ops', memberIds: [outsider.userId] }).expect(400)
      .expect(({ body }) => expect(body.code).toBe('MEMBER_NOT_FOUND'));
    // Same name → a suffixed slug.
    const dup = await f.http.post(`${f.base}/workspaces`).set(f.as(admin.token)).send({ name: 'Customer Support' }).expect(201);
    expect(dup.body.slug).toMatch(/^customer-support-[a-z0-9]+$/);
    await f.http.delete(`${f.base}/workspaces/${dup.body.id}`).set(f.as(admin.token)).expect(200);
  });

  it('lists workspaces in the shape the header switcher relies on, with filters', async () => {
    const res = await f.http.get(`${f.base}/workspaces`).set(f.as(admin.token)).expect(200);
    expect(Object.keys(res.body)).toEqual(['workspaces']);
    expect(res.body.workspaces[0]).toEqual(
      expect.objectContaining({
        id: wsId,
        organizationId: f.orgId,
        name: 'Customer Support',
        slug: 'customer-support',
        description: 'Tier 1 and 2',
        status: 'ACTIVE',
        memberCount: 2,
        createdAt: expect.any(String),
      }),
    );
    const search = await f.http.get(`${f.base}/workspaces?search=tier`).set(f.as(admin.token)).expect(200);
    expect(search.body.workspaces).toHaveLength(1);
    const archived = await f.http.get(`${f.base}/workspaces?status=ARCHIVED`).set(f.as(admin.token)).expect(200);
    expect(archived.body.workspaces).toHaveLength(0);
  });

  it('updates, archives and restores', async () => {
    const upd = await f.http.patch(`${f.base}/workspaces/${wsId}`).set(f.as(admin.token)).send({ name: 'Support', slug: 'support', description: '' }).expect(200);
    expect(upd.body).toMatchObject({ name: 'Support', slug: 'support', description: null });

    const arch = await f.http.post(`${f.base}/workspaces/${wsId}/archive`).set(f.as(admin.token)).expect(200);
    expect(arch.body).toMatchObject({ status: 'ARCHIVED', archivedAt: expect.any(String) });
    const listed = await f.http.get(`${f.base}/workspaces?status=ARCHIVED`).set(f.as(admin.token)).expect(200);
    expect(listed.body.workspaces.map((w: { id: string }) => w.id)).toEqual([wsId]);

    const rest = await f.http.post(`${f.base}/workspaces/${wsId}/restore`).set(f.as(admin.token)).expect(200);
    expect(rest.body).toMatchObject({ status: 'ACTIVE', archivedAt: null });
  });

  it('manages members: add (skipping existing), change role, remove', async () => {
    const add = await f.http
      .post(`${f.base}/workspaces/${wsId}/members`)
      .set(f.as(admin.token))
      .send({ userIds: [manager.userId, viewer.userId], role: 'VIEWER' })
      .expect(201);
    expect(add.body.added).toBe(1);
    expect(add.body.members).toHaveLength(3);

    const role = await f.http.patch(`${f.base}/workspaces/${wsId}/members/${manager.userId}`).set(f.as(admin.token)).send({ role: 'ADMIN' }).expect(200);
    expect(role.body).toMatchObject({ user: { id: manager.userId }, role: 'ADMIN' });
    await f.http.patch(`${f.base}/workspaces/${wsId}/members/${manager.userId}`).set(f.as(admin.token)).send({ role: 'OWNER' }).expect(400);

    await f.http.delete(`${f.base}/workspaces/${wsId}/members/${viewer.userId}`).set(f.as(admin.token)).expect(200);
    await f.http.delete(`${f.base}/workspaces/${wsId}/members/${viewer.userId}`).set(f.as(admin.token)).expect(404)
      .expect(({ body }) => expect(body.code).toBe('WORKSPACE_MEMBER_NOT_FOUND'));
    const detail = await f.http.get(`${f.base}/workspaces/${wsId}`).set(f.as(admin.token)).expect(200);
    expect(detail.body.memberCount).toBe(2);
  });

  it('stores settings and merges preferences', async () => {
    const defaults = await f.http.get(`${f.base}/workspaces/${wsId}/settings`).set(f.as(admin.token)).expect(200);
    expect(defaults.body).toMatchObject({ timezone: null, defaultLanguage: null, color: '#16A34A', allowMemberInvites: true, preferences: {} });

    const res = await f.http
      .patch(`${f.base}/workspaces/${wsId}/settings`)
      .set(f.as(admin.token))
      .send({ timezone: 'Asia/Kolkata', defaultLanguage: 'hi', allowMemberInvites: false, preferences: { defaultView: 'board', 'digest.daily': true, pageSize: 50 } })
      .expect(200);
    expect(res.body).toMatchObject({ timezone: 'Asia/Kolkata', defaultLanguage: 'hi', allowMemberInvites: false, preferences: { defaultView: 'board', 'digest.daily': true, pageSize: 50 } });

    const merged = await f.http
      .patch(`${f.base}/workspaces/${wsId}/settings`)
      .set(f.as(admin.token))
      .send({ timezone: null, preferences: { pageSize: null, theme: 'compact' } })
      .expect(200);
    expect(merged.body).toMatchObject({ timezone: null, preferences: { defaultView: 'board', 'digest.daily': true, theme: 'compact' } });
    expect(merged.body.preferences.pageSize).toBeUndefined();

    await f.http.patch(`${f.base}/workspaces/${wsId}/settings`).set(f.as(admin.token)).send({ timezone: 'Mars/Base' }).expect(400);
    await f.http.patch(`${f.base}/workspaces/${wsId}/settings`).set(f.as(admin.token)).send({ preferences: { nested: { a: 1 } } }).expect(400);
    await f.http.patch(`${f.base}/workspaces/${wsId}/settings`).set(f.as(admin.token)).send({ color: 'blue' }).expect(400);
  });

  it('enforces permissions: employees have no workspace access, not even to one they belonged to', async () => {
    await f.http.get(`${f.base}/workspaces`).set(f.as(viewer.token)).expect(403);
    await f.http.get(`${f.base}/workspaces/${wsId}`).set(f.as(viewer.token)).expect(403);
    await f.http.get(`${f.base}/workspaces/${wsId}/members`).set(f.as(viewer.token)).expect(403);
    await f.http.get(`${f.base}/workspaces/${wsId}/settings`).set(f.as(viewer.token)).expect(403);
    await f.http.post(`${f.base}/workspaces`).set(f.as(viewer.token)).send({ name: 'Nope' }).expect(403);
    await f.http.patch(`${f.base}/workspaces/${wsId}`).set(f.as(viewer.token)).send({ name: 'Nope' }).expect(403);
    await f.http.post(`${f.base}/workspaces/${wsId}/archive`).set(f.as(viewer.token)).expect(403);
    await f.http.post(`${f.base}/workspaces/${wsId}/members`).set(f.as(viewer.token)).send({ userIds: [viewer.userId] }).expect(403);
    await f.http.patch(`${f.base}/workspaces/${wsId}/settings`).set(f.as(viewer.token)).send({ color: '#000000' }).expect(403);
    await f.http.delete(`${f.base}/workspaces/${wsId}`).set(f.as(viewer.token)).expect(403);
    await f.http.get(`${f.base}/workspaces/00000000-0000-4000-8000-000000000000`).set(f.as(admin.token)).expect(404);
  });

  it('deletes a workspace with its members and settings', async () => {
    await f.http.delete(`${f.base}/workspaces/${wsId}`).set(f.as(admin.token)).expect(200);
    expect(f.db.tables.workspaceMember.filter((m) => m.workspaceId === wsId)).toHaveLength(0);
    expect(f.db.tables.workspaceSettings.filter((s) => s.workspaceId === wsId)).toHaveLength(0);
    await f.http.get(`${f.base}/workspaces/${wsId}`).set(f.as(admin.token)).expect(404);
  });

  it('audits changes and records activity', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.module === 'workspaces' && a.entityId === wsId);
    expect(audits.map((a) => a.action)).toEqual(expect.arrayContaining(['CREATE', 'UPDATE', 'DELETE']));
    const rename = audits.find((a) => a.action === 'UPDATE' && a.changedFields.includes('name'))!;
    expect(rename).toMatchObject({ actorUserId: admin.userId, oldValue: { name: 'Customer Support' }, newValue: { name: 'Support' } });
    const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId).map((a) => a.description);
    expect(activity).toEqual(
      expect.arrayContaining([
        'created workspace "Customer Support"',
        'archived workspace "Support"',
        'restored workspace "Support"',
        'added manager@example.com to workspace "Support"',
        'removed viewer@example.com from workspace "Support"',
        'deleted workspace "Support"',
      ]),
    );
  });
});
