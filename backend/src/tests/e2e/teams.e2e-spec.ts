import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

describe('Teams (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let employee: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let deptId = '';
  let teamId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    manager = await f.member('manager@example.com', 'ADMIN');
    employee = await f.member('employee@example.com', 'MEMBER');
    viewer = await f.member('viewer@example.com', 'MEMBER');
    const dept = await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name: 'Engineering' }).expect(201);
    deptId = dept.body.id;
    // The team manager works in the Engineering department.
    await f.db.membership.update({ where: { id: manager.membershipId }, data: { departmentId: deptId } });
  });

  afterAll(async () => {
    await f?.close();
  });

  it('creates a team whose manager becomes a member', async () => {
    const res = await f.http
      .post(`${f.base}/teams`)
      .set(f.as(manager.token))
      .send({ name: ' Platform ', description: 'Core services', departmentId: deptId, managerUserId: manager.userId, memberIds: [employee.userId] })
      .expect(201);
    teamId = res.body.id;
    expect(res.body).toMatchObject({
      name: 'Platform',
      description: 'Core services',
      department: { id: deptId, name: 'Engineering' },
      manager: { id: manager.userId, email: 'manager@example.com' },
      memberCount: 2,
    });
  });

  it('validates names, departments and managers', async () => {
    await f.http.post(`${f.base}/teams`).set(f.as(f.owner.token)).send({ name: 'platform' }).expect(201);
    await f.http
      .post(`${f.base}/teams`)
      .set(f.as(f.owner.token))
      .send({ name: 'Platform' })
      .expect(409)
      .expect(({ body }) => expect(body.code).toBe('TEAM_EXISTS'));
    await f.http
      .post(`${f.base}/teams`)
      .set(f.as(f.owner.token))
      .send({ name: 'Ghost dept', departmentId: '00000000-0000-4000-8000-000000000000' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('DEPARTMENT_NOT_FOUND'));
    const outsider = await f.signUp('outsider@example.com');
    await f.http
      .post(`${f.base}/teams`)
      .set(f.as(f.owner.token))
      .send({ name: 'Outsiders', managerUserId: outsider.userId })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('MEMBER_NOT_FOUND'));
    await f.http.post(`${f.base}/teams`).set(f.as(f.owner.token)).send({ name: 'x' }).expect(400);
  });

  it('lists with search, department filter, member filter, sort and pagination', async () => {
    await f.http.post(`${f.base}/teams`).set(f.as(f.owner.token)).send({ name: 'Mobile', departmentId: deptId }).expect(201);
    await f.http.post(`${f.base}/teams`).set(f.as(f.owner.token)).send({ name: 'Billing squad' }).expect(201);

    const page = await f.http.get(`${f.base}/teams?pageSize=2`).set(f.as(manager.token)).expect(200);
    expect(page.body).toMatchObject({ total: 4, page: 1, pageSize: 2, pageCount: 2 });
    expect(page.body.items.map((t: { name: string }) => t.name)).toEqual(['Billing squad', 'Mobile']);

    const byDept = await f.http.get(`${f.base}/teams?departmentId=${deptId}`).set(f.as(manager.token)).expect(200);
    expect(byDept.body.items.map((t: { name: string }) => t.name).sort()).toEqual(['Mobile', 'Platform']);

    const noDept = await f.http.get(`${f.base}/teams?departmentId=none`).set(f.as(manager.token)).expect(200);
    expect(noDept.body.items.map((t: { name: string }) => t.name).sort()).toEqual(['Billing squad', 'platform']);

    const search = await f.http.get(`${f.base}/teams?search=squad`).set(f.as(manager.token)).expect(200);
    expect(search.body.items.map((t: { name: string }) => t.name)).toEqual(['Billing squad']);

    const mine = await f.http.get(`${f.base}/teams?userId=${employee.userId}`).set(f.as(manager.token)).expect(200);
    expect(mine.body.items.map((t: { name: string }) => t.name)).toEqual(['Platform']);

    const desc = await f.http.get(`${f.base}/teams?sort=name&order=desc&pageSize=1`).set(f.as(manager.token)).expect(200);
    expect(desc.body.items[0].name).toBe('platform');

    await f.http.get(`${f.base}/teams?departmentId=nope`).set(f.as(manager.token)).expect(400);
  });

  it('returns the team with its members', async () => {
    const res = await f.http.get(`${f.base}/teams/${teamId}`).set(f.as(manager.token)).expect(200);
    expect(res.body.members).toHaveLength(2);
    expect(res.body.members.find((m: { id: string }) => m.id === manager.userId)).toMatchObject({ isManager: true, role: 'ADMIN', status: 'ACTIVE' });
  });

  it('adds, removes and replaces members, always keeping the manager', async () => {
    const added = await f.http.post(`${f.base}/teams/${teamId}/members`).set(f.as(manager.token)).send({ userIds: [viewer.userId] }).expect(201);
    expect(added.body.memberCount).toBe(3);

    await f.http
      .delete(`${f.base}/teams/${teamId}/members/${manager.userId}`)
      .set(f.as(manager.token))
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('TEAM_MANAGER_REQUIRED'));
    const removed = await f.http.delete(`${f.base}/teams/${teamId}/members/${viewer.userId}`).set(f.as(manager.token)).expect(200);
    expect(removed.body.memberCount).toBe(2);
    await f.http.delete(`${f.base}/teams/${teamId}/members/${viewer.userId}`).set(f.as(manager.token)).expect(404);

    const set = await f.http.put(`${f.base}/teams/${teamId}/members`).set(f.as(manager.token)).send({ userIds: [viewer.userId] }).expect(200);
    expect(set.body.members.map((m: { email: string }) => m.email).sort()).toEqual(['manager@example.com', 'viewer@example.com']);
  });

  it('updates the manager (who joins the team) and the department', async () => {
    const res = await f.http
      .patch(`${f.base}/teams/${teamId}`)
      .set(f.as(manager.token))
      .send({ managerUserId: employee.userId, departmentId: null, description: 'Platform & infra' })
      .expect(200);
    expect(res.body).toMatchObject({ manager: { id: employee.userId }, department: null, description: 'Platform & infra', memberCount: 3 });
  });

  it('keeps employees who run teams to the teams of their own department', async () => {
    const other = await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name: 'Finance' }).expect(201);
    const team = await f.http.post(`${f.base}/teams`).set(f.as(f.owner.token)).send({ name: 'Payroll', departmentId: other.body.id }).expect(201);
    // Owners (and legacy admins) work in every sector; an employee allowed to run teams stays in their own.
    const lead = await f.member('lead@example.com', 'MEMBER');
    await f.db.membership.update({ where: { id: lead.membershipId }, data: { departmentId: deptId } });
    const role = await f.http.post(`${f.base}/roles`).set(f.as(f.owner.token)).send({ name: 'Team lead', permissions: ['team:create', 'team:update', 'member:update'] }).expect(201);
    await f.http.post(`${f.base}/roles/${role.body.id}/members`).set(f.as(f.owner.token)).send({ userIds: [lead.userId] }).expect(201);
    const mine = await f.http.post(`${f.base}/teams`).set(f.as(lead.token)).send({ name: 'Mine', departmentId: deptId }).expect(201);
    const sector = ({ body }: { body: { code: string } }) => expect(body.code).toBe('SECTOR_FORBIDDEN');
    // Joining that team would open the Finance agents and documents to them.
    await f.http.post(`${f.base}/teams/${team.body.id}/members`).set(f.as(lead.token)).send({ userIds: [lead.userId] }).expect(403).expect(sector);
    await f.http.put(`${f.base}/users/${lead.userId}/teams`).set(f.as(lead.token)).send({ teamIds: [team.body.id] }).expect(403).expect(sector);
    await f.http.post(`${f.base}/teams`).set(f.as(lead.token)).send({ name: 'Theirs', departmentId: other.body.id }).expect(403).expect(sector);
    await f.http.patch(`${f.base}/teams/${mine.body.id}`).set(f.as(lead.token)).send({ departmentId: other.body.id }).expect(403).expect(sector);
    await f.http.delete(`${f.base}/teams/${mine.body.id}`).set(f.as(f.owner.token)).expect(200);
    await f.http.delete(`${f.base}/teams/${team.body.id}`).set(f.as(f.owner.token)).expect(200);
  });

  it('enforces permissions: employees have no team access, admins and owners read, create, update and delete', async () => {
    // Not even the team's own manager (an employee) reads it without team:read.
    await f.http.get(`${f.base}/teams`).set(f.as(employee.token)).expect(403);
    await f.http.get(`${f.base}/teams/${teamId}`).set(f.as(employee.token)).expect(403);
    await f.http.get(`${f.base}/teams/${teamId}`).set(f.as(viewer.token)).expect(403);
    await f.http.post(`${f.base}/teams`).set(f.as(viewer.token)).send({ name: 'Nope' }).expect(403);
    await f.http.post(`${f.base}/teams`).set(f.as(employee.token)).send({ name: 'Nope' }).expect(403);
    await f.http.patch(`${f.base}/teams/${teamId}`).set(f.as(viewer.token)).send({ name: 'Nope' }).expect(403);
    await f.http.put(`${f.base}/teams/${teamId}/members`).set(f.as(employee.token)).send({ userIds: [] }).expect(403);
    await f.http.delete(`${f.base}/teams/${teamId}`).set(f.as(employee.token)).expect(403);
    await f.http.delete(`${f.base}/teams/${teamId}`).set(f.as(viewer.token)).expect(403);
  });

  it('writes audit records and activity entries', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.entityId === teamId);
    expect(audits[0]).toMatchObject({ module: 'teams', action: 'CREATE', entityType: 'Team', actorUserId: manager.userId });
    expect(audits.filter((a) => a.action === 'UPDATE').length).toBeGreaterThanOrEqual(4);
    const activity = f.db.tables.activityLog.filter((a) => a.targetId === teamId).map((a) => a.description);
    expect(activity).toEqual(expect.arrayContaining(['created team "Platform"', 'changed the members of team "Platform"', 'updated team "Platform"']));
  });

  it('deletes a team without touching its people', async () => {
    await f.http.delete(`${f.base}/teams/${teamId}`).set(f.as(f.owner.token)).expect(200);
    await f.http.get(`${f.base}/teams/${teamId}`).set(f.as(f.owner.token)).expect(404);
    expect(f.db.tables.teamMember.filter((m) => m.teamId === teamId)).toHaveLength(0);
    expect(f.db.tables.membership.some((m) => m.userId === employee.userId)).toBe(true);
    await f.flush();
    expect(f.db.tables.auditLog.some((a) => a.entityId === teamId && a.action === 'DELETE')).toBe(true);
  });
});
