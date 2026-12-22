import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { API } from '../support/foundation-app.js';
import { STRONG_PASSWORD } from '../support/auth-harness.js';

const tokenFrom = (url: string | undefined) => new URL(url!).searchParams.get('token')!;

/**
 * Users end to end: directory filters, invitations (email link, preview, accept as an existing or a
 * new account, resend, revoke), owner-created accounts, role hierarchy and last-owner protection,
 * custom roles and teams, deactivation, removal, password reset, CSV export/import, RBAC and audit.
 */
describe('Users (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let deptId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    await f.usePlan('business');
    admin = await f.member('admin@example.com', 'ADMIN');
    // An employee who looks after people: edits and exports them, but ranks below admins and owners.
    manager = await f.member('manager@example.com', 'MEMBER');
    for (const permission of ['member:update', 'member:export']) {
      await f.http.put(`${f.base}/permissions/users/${manager.userId}/overrides`).set(f.as(f.owner.token)).send({ permission, effect: 'ALLOW' }).expect(200);
    }
    // An employee who may look people up but change nothing. Employees do not see the directory by default.
    viewer = await f.member('viewer@example.com', 'MEMBER');
    await f.http.put(`${f.base}/permissions/users/${viewer.userId}/overrides`).set(f.as(f.owner.token)).send({ permission: 'member:read', effect: 'ALLOW' }).expect(200);
    const dept = await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name: 'Sales' }).expect(201);
    deptId = dept.body.id;
  });

  afterAll(async () => {
    await f?.close();
  });

  it('lists members with search, filters, sort and pagination', async () => {
    const all = await f.http.get(`${f.base}/users`).set(f.as(viewer.token)).expect(200);
    expect(all.body).toMatchObject({ total: 4, page: 1 });
    expect(all.body.items[0]).toMatchObject({
      email: expect.any(String),
      role: expect.any(String),
      roleName: expect.any(String),
      status: 'ACTIVE',
      teams: [],
      customRoles: [],
    });

    const search = await f.http.get(`${f.base}/users?search=manag`).set(f.as(viewer.token)).expect(200);
    expect(search.body.items.map((u: { email: string }) => u.email)).toEqual(['manager@example.com']);

    const byRole = await f.http.get(`${f.base}/users?role=OWNER`).set(f.as(viewer.token)).expect(200);
    expect(byRole.body.items.map((u: { email: string }) => u.email)).toEqual(['owner@example.com']);

    const sorted = await f.http.get(`${f.base}/users?sort=email&order=desc&pageSize=2`).set(f.as(viewer.token)).expect(200);
    expect(sorted.body).toMatchObject({ total: 4, pageCount: 2 });
    expect(sorted.body.items.map((u: { email: string }) => u.email)).toEqual(['viewer@example.com', 'owner@example.com']);

    await f.http.get(`${f.base}/users?status=NOPE`).set(f.as(viewer.token)).expect(400);
  });

  it('keeps /users/lookup working alongside /users/:userId', async () => {
    const res = await f.http.get(`${f.base}/users/lookup?search=admin`).set(f.as(viewer.token)).expect(200);
    expect(res.body.users.map((u: { email: string }) => u.email)).toEqual(['admin@example.com']);
  });

  it('only lets organization owners add people and rejects retired roles', async () => {
    for (const actor of [manager, admin, viewer]) {
      for (const path of ['users', 'users/invite', 'users/import']) {
        await f.http.post(`${f.base}/${path}`).set(f.as(actor.token)).send({ role: 'MEMBER' }).expect(403);
      }
    }
    for (const role of ['ADMIN', 'MANAGER', 'VIEWER']) {
      await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'blocked@example.com', role }).expect(400);
    }
  });

  it('invites a new person, who previews and accepts by creating an account', async () => {
    const res = await f.http
      .post(`${f.base}/users/invite`)
      .set(f.as(f.owner.token))
      .send({ email: ' New.Hire@Example.com ', role: 'MEMBER', firstName: 'Nia', lastName: 'Hire', departmentId: deptId, jobTitle: 'SDR' })
      .expect(201);
    expect(res.body).toMatchObject({
      email: 'new.hire@example.com',
      name: 'Nia Hire',
      status: 'INVITED',
      role: 'MEMBER',
      jobTitle: 'SDR',
      department: { id: deptId, name: 'Sales' },
    });
    const userId = res.body.id;

    const mail = f.mail.last('new.hire@example.com', 'invitation');
    expect(mail.actionUrl).toMatch(/^http:\/\/localhost:3000\/invite\?token=/);
    const token = tokenFrom(mail.actionUrl);
    expect(f.db.tables.invitation.find((i) => i.email === 'new.hire@example.com')!.tokenHash).not.toBe(token);

    const preview = await f.http.get(`${API}/invitations/preview?token=${token}`).expect(200);
    expect(preview.body).toMatchObject({
      email: 'new.hire@example.com',
      role: 'MEMBER',
      roleName: 'Employee',
      organization: { name: 'Acme Corp' },
      invitedBy: { name: 'Olivia Owner' },
      accountExists: false,
    });
    const exp = new Date(preview.body.expiresAt).getTime() - Date.now();
    expect(exp).toBeGreaterThan(6.9 * 86_400_000);
    expect(exp).toBeLessThanOrEqual(7 * 86_400_000);

    // Invited people can't reach the organization yet.
    await f.http
      .post(`${API}/invitations/accept-new`)
      .send({ token, name: 'Nia Hire', password: 'short' })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('WEAK_PASSWORD'));
    const accepted = await f.http
      .post(`${API}/invitations/accept-new`)
      .send({ token, name: 'Nia Hire', password: STRONG_PASSWORD })
      .expect(200);
    expect(accepted.body).toMatchObject({ accessToken: expect.any(String), user: { email: 'new.hire@example.com', emailVerified: true } });
    expect(accepted.headers['set-cookie']).toBeDefined();

    // The new employee is in: they reach the organization, but the member directory stays closed to employees.
    await f.http.get(f.base).set(f.as(accepted.body.accessToken)).expect(200);
    await f.http.get(`${f.base}/users/${userId}`).set(f.as(accepted.body.accessToken)).expect(403);
    const me = await f.http.get(`${f.base}/users/${userId}`).set(f.as(f.owner.token)).expect(200);
    expect(me.body).toMatchObject({ status: 'ACTIVE', joinedAt: expect.any(String) });
    expect(me.body.effectivePermissions).toContain('ai:access');
    expect(me.body.effectivePermissions).not.toContain('member:read');

    // Single use.
    await f.http.get(`${API}/invitations/preview?token=${token}`).expect(410)
      .expect(({ body }) => expect(body.code).toBe('INVITATION_ACCEPTED'));
    await f.http.get(`${API}/invitations/preview?token=${'x'.repeat(43)}`).expect(404);
  });

  it('invites an existing account, which accepts while signed in (email must match)', async () => {
    const other = await f.signUp('existing@example.com', 'Ella Existing');
    await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'existing@example.com', role: 'MEMBER' }).expect(201);
    const token = tokenFrom(f.mail.last('existing@example.com', 'invitation').actionUrl);

    const preview = await f.http.get(`${API}/invitations/preview?token=${token}`).expect(200);
    expect(preview.body.accountExists).toBe(true);
    await f.http.post(`${API}/invitations/accept-new`).send({ token, name: 'X', password: STRONG_PASSWORD }).expect(409)
      .expect(({ body }) => expect(body.code).toBe('ACCOUNT_EXISTS'));
    await f.http.get(f.base).set(f.as(other.token)).expect(403)
      .expect(({ body }) => expect(body.code).toBe('INVITATION_PENDING'));

    await f.http.post(`${API}/invitations/accept`).set(f.as(viewer.token)).send({ token }).expect(403)
      .expect(({ body }) => expect(body.code).toBe('INVITATION_EMAIL_MISMATCH'));
    const ok = await f.http.post(`${API}/invitations/accept`).set(f.as(other.token)).send({ token }).expect(200);
    expect(ok.body).toMatchObject({ success: true, organization: { id: f.orgId } });
    await f.http.get(f.base).set(f.as(other.token)).expect(200);
  });

  it('rejects duplicate invitations, resends and revokes', async () => {
    const res = await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'pending@example.com' }).expect(201);
    const userId = res.body.id;
    await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'pending@example.com' }).expect(409)
      .expect(({ body }) => expect(body.code).toBe('ALREADY_INVITED'));
    await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'viewer@example.com' }).expect(409)
      .expect(({ body }) => expect(body.code).toBe('MEMBER_EXISTS'));

    const first = tokenFrom(f.mail.last('pending@example.com', 'invitation').actionUrl);
    await f.http.post(`${f.base}/users/${userId}/invitation/resend`).set(f.as(f.owner.token)).expect(200);
    const second = tokenFrom(f.mail.last('pending@example.com', 'invitation').actionUrl);
    expect(second).not.toBe(first);
    await f.http.get(`${API}/invitations/preview?token=${first}`).expect(410)
      .expect(({ body }) => expect(body.code).toBe('INVITATION_REVOKED'));

    const detail = await f.http.get(`${f.base}/users/${userId}`).set(f.as(viewer.token)).expect(200);
    expect(detail.body.invitation).toMatchObject({ expired: false, invitedBy: { email: 'owner@example.com' } });

    await f.http.delete(`${f.base}/users/${userId}/invitation`).set(f.as(f.owner.token)).expect(200);
    // The seat and its invitations are gone: the link is simply invalid now.
    await f.http.get(`${API}/invitations/preview?token=${second}`).expect(404);
    await f.http.get(`${f.base}/users/${userId}`).set(f.as(viewer.token)).expect(404);
    // The placeholder account is gone, so the address can register normally.
    expect(f.db.tables.user.some((u) => u.email === 'pending@example.com')).toBe(false);
  });

  it('enforces the allowed email domains setting', async () => {
    await f.db.organizationSettings.create({ data: { organizationId: f.orgId, allowedEmailDomains: ['acme.com'] } });
    await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'x@gmail.com' }).expect(400)
      .expect(({ body }) => expect(body.code).toBe('EMAIL_DOMAIN_NOT_ALLOWED'));
    await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'x@eu.acme.com' }).expect(201);
    f.db.tables.organizationSettings.length = 0;
  });

  it('creates users: new accounts get a set-password link, existing accounts just join', async () => {
    const res = await f.http
      .post(`${f.base}/users`)
      .set(f.as(f.owner.token))
      .send({ email: 'created@example.com', firstName: 'Cara', lastName: 'Created', phone: '+919876543210', role: 'MEMBER' })
      .expect(201);
    expect(res.body).toMatchObject({ name: 'Cara Created', status: 'ACTIVE', phone: '+919876543210' });
    expect(f.mail.lastResetToken('created@example.com')).toBeTruthy();
    expect(f.mail.last('created@example.com', 'member-added').subject).toContain('Acme Corp');

    const withPassword = await f.http
      .post(`${f.base}/users`)
      .set(f.as(f.owner.token))
      .send({ email: 'pw@example.com', firstName: 'Pat', lastName: 'Word', password: STRONG_PASSWORD })
      .expect(201);
    expect(withPassword.body.emailVerified).toBe(true);
    await f.http.post(`${API}/auth/login`).send({ email: 'pw@example.com', password: STRONG_PASSWORD }).expect(200);

    await f.signUp('solo@example.com', 'Sam Solo');
    const existing = await f.http
      .post(`${f.base}/users`)
      .set(f.as(f.owner.token))
      .send({ email: 'solo@example.com', firstName: 'Ignored', lastName: 'Name' })
      .expect(201);
    expect(existing.body).toMatchObject({ name: 'Sam Solo', status: 'ACTIVE' });

    await f.http.post(`${f.base}/users`).set(f.as(f.owner.token)).send({ email: 'bad', firstName: 'A', lastName: 'B' }).expect(400);
    await f.http.post(`${f.base}/users`).set(f.as(f.owner.token)).send({ email: 'nofirst@example.com', lastName: 'B' }).expect(400);
  });

  it('edits profiles and placement', async () => {
    // The department decides whose agents and documents someone can open, so only owners assign it.
    await f.http.patch(`${f.base}/users/${viewer.userId}`).set(f.as(manager.token)).send({ departmentId: deptId }).expect(403)
      .expect(({ body }) => expect(body.code).toBe('OWNER_ONLY'));
    await f.http.patch(`${f.base}/users/${viewer.userId}`).set(f.as(f.owner.token)).send({ departmentId: deptId }).expect(200);
    const res = await f.http
      .patch(`${f.base}/users/${viewer.userId}`)
      .set(f.as(manager.token))
      .send({ firstName: 'Vera', lastName: 'Viewer', jobTitle: 'Analyst', departmentId: deptId, phone: '' })
      .expect(200);
    expect(res.body).toMatchObject({ name: 'Vera Viewer', jobTitle: 'Analyst', department: { name: 'Sales' }, phone: null });
    await f.http.patch(`${f.base}/users/${viewer.userId}`).set(f.as(manager.token)).send({ phone: '12345' }).expect(400);
    await f.http.patch(`${f.base}/users/${viewer.userId}`).set(f.as(f.owner.token)).send({ departmentId: '00000000-0000-4000-8000-000000000000' }).expect(400)
      .expect(({ body }) => expect(body.code).toBe('DEPARTMENT_NOT_FOUND'));
    // Employees who manage people can't edit people above them.
    await f.http.patch(`${f.base}/users/${admin.userId}`).set(f.as(manager.token)).send({ jobTitle: 'X' }).expect(403)
      .expect(({ body }) => expect(body.code).toBe('ROLE_HIERARCHY'));

    const filtered = await f.http.get(`${f.base}/users?departmentId=${deptId}`).set(f.as(viewer.token)).expect(200);
    expect(filtered.body.items.map((u: { email: string }) => u.email).sort()).toEqual(['new.hire@example.com', 'viewer@example.com']);
  });

  it('changes roles within the hierarchy and protects the last owner', async () => {
    await f.http.patch(`${f.base}/users/${viewer.userId}/role`).set(f.as(manager.token)).send({ role: 'MEMBER' }).expect(403); // owners only
    await f.http.patch(`${f.base}/users/${viewer.userId}/role`).set(f.as(admin.token)).send({ role: 'OWNER' }).expect(403)
      .expect(({ body }) => expect(body.code).toBe('INSUFFICIENT_ROLE'));
    await f.http.patch(`${f.base}/users/${f.owner.userId}/role`).set(f.as(admin.token)).send({ role: 'MEMBER' }).expect(403);
    await f.http.patch(`${f.base}/users/${f.owner.userId}/role`).set(f.as(f.owner.token)).send({ role: 'MEMBER' }).expect(409)
      .expect(({ body }) => expect(body.code).toBe('LAST_OWNER'));

    const res = await f.http.patch(`${f.base}/users/${viewer.userId}/role`).set(f.as(f.owner.token)).send({ role: 'OWNER' }).expect(200);
    expect(res.body).toMatchObject({ role: 'OWNER', roleName: 'Organization Owner' });
    // Effective permissions follow immediately (cache invalidated).
    const detail = await f.http.get(`${f.base}/users/${viewer.userId}`).set(f.as(viewer.token)).expect(200);
    expect(detail.body.effectivePermissions).toContain('billing:manage');
    // With a second owner the role can be handed back.
    const back = await f.http.patch(`${f.base}/users/${viewer.userId}/role`).set(f.as(f.owner.token)).send({ role: 'MEMBER' }).expect(200);
    expect(back.body).toMatchObject({ role: 'MEMBER', roleName: 'Employee' });
    const after = await f.http.get(`${f.base}/users/${viewer.userId}`).set(f.as(viewer.token)).expect(200);
    expect(after.body.effectivePermissions).toContain('ai:access');
    expect(after.body.effectivePermissions).not.toContain('billing:manage');
  });

  it('assigns custom roles (only within the assigner\'s permissions) and teams', async () => {
    const safe = await f.db.role.create({ data: { organizationId: f.orgId, key: 'reporter', name: 'Reporter', permissions: ['analytics:read', 'activity:read'] } });
    const risky = await f.db.role.create({ data: { organizationId: f.orgId, key: 'biller', name: 'Biller', permissions: ['billing:manage'] } });
    const team = await f.db.team.create({ data: { organizationId: f.orgId, name: 'Closers' } });

    await f.http.put(`${f.base}/users/${viewer.userId}/roles`).set(f.as(admin.token)).send({ roleIds: [risky.id] }).expect(403)
      .expect(({ body }) => expect(body.code).toBe('ROLE_HIERARCHY'));
    const res = await f.http.put(`${f.base}/users/${viewer.userId}/roles`).set(f.as(admin.token)).send({ roleIds: [safe.id] }).expect(200);
    expect(res.body.customRoles).toEqual([expect.objectContaining({ id: safe.id, name: 'Reporter' })]);
    const perms = await f.http.get(`${f.base}/users/${viewer.userId}`).set(f.as(viewer.token)).expect(200);
    expect(perms.body.effectivePermissions).toContain('activity:read');

    const teams = await f.http.put(`${f.base}/users/${viewer.userId}/teams`).set(f.as(manager.token)).send({ teamIds: [team.id] }).expect(200);
    expect(teams.body.teams).toEqual([{ id: team.id, name: 'Closers' }]);
    const byTeam = await f.http.get(`${f.base}/users?teamId=${team.id}`).set(f.as(viewer.token)).expect(200);
    expect(byTeam.body.items.map((u: { id: string }) => u.id)).toEqual([viewer.userId]);
    const byRole = await f.http.get(`${f.base}/users?customRoleId=${safe.id}`).set(f.as(viewer.token)).expect(200);
    expect(byRole.body.total).toBe(1);
  });

  it('deactivates (access denied), reactivates, bulk-deactivates and never locks itself out', async () => {
    await f.http.post(`${f.base}/users/${f.owner.userId}/deactivate`).set(f.as(f.owner.token)).expect(403)
      .expect(({ body }) => expect(body.code).toBe('CANNOT_MODIFY_SELF'));
    await f.http.post(`${f.base}/users/${f.owner.userId}/deactivate`).set(f.as(admin.token)).expect(403);

    const res = await f.http.post(`${f.base}/users/${viewer.userId}/deactivate`).set(f.as(manager.token)).expect(200);
    expect(res.body).toMatchObject({ status: 'DEACTIVATED', deactivatedAt: expect.any(String) });
    await f.http.get(`${f.base}/users`).set(f.as(viewer.token)).expect(403)
      .expect(({ body }) => expect(body.code).toBe('MEMBERSHIP_DEACTIVATED'));
    await f.http.post(`${f.base}/users/${viewer.userId}/reactivate`).set(f.as(manager.token)).expect(200);
    await f.http.get(`${f.base}/users`).set(f.as(viewer.token)).expect(200);

    const bulk = await f.http
      .post(`${f.base}/users/bulk/deactivate`)
      .set(f.as(admin.token))
      .send({ userIds: [viewer.userId, f.owner.userId] })
      .expect(200);
    expect(bulk.body.results).toEqual([
      { userId: viewer.userId, ok: true },
      expect.objectContaining({ userId: f.owner.userId, ok: false, code: 'ROLE_HIERARCHY' }),
    ]);
    const deactivated = await f.http.get(`${f.base}/users?status=DEACTIVATED`).set(f.as(admin.token)).expect(200);
    expect(deactivated.body.items.map((u: { id: string }) => u.id)).toEqual([viewer.userId]);
    await f.http.post(`${f.base}/users/${viewer.userId}/reactivate`).set(f.as(admin.token)).expect(200);
  });

  it('sends an admin-triggered password reset', async () => {
    const before = f.mail.sendPasswordReset.mock.calls.length;
    const res = await f.http.post(`${f.base}/users/${viewer.userId}/password-reset`).set(f.as(manager.token)).expect(200);
    expect(res.body.message).toContain('viewer@example.com');
    expect(f.mail.sendPasswordReset.mock.calls.length).toBe(before + 1);
    expect(f.mail.lastResetToken('viewer@example.com')).toBeTruthy();
  });

  it('exports CSV and imports CSV with per-row results', async () => {
    const csv = await f.http.get(`${f.base}/users/export?role=ADMIN`).set(f.as(manager.token)).expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('First name,Last name,Name,Email');
    expect(csv.text).toContain('admin@example.com');
    expect(csv.text).not.toContain('viewer@example.com');
    const readOnly = await f.member("readonly@example.com", "MEMBER");
    await f.http.get(`${f.base}/users/export`).set(f.as(readOnly.token)).expect(403);

    const body = [
      'Email,First name,Last name,Role,Department,Job title',
      'imp1@example.com,Ivy,One,Member,Sales,Lead',
      'imp2@example.com,Ian,Two,,,',
      'imp2@example.com,Dup,Row,,,',
      'not-an-email,X,Y,,,',
      'admin@example.com,Already,Here,,,',
      'imp3@example.com,Ida,Three,Employee,,',
      'imp4@example.com,Ike,Four,Wizard,,',
      'imp5@example.com,Ola,Five,,Nowhere,',
    ].join('\r\n');
    await f.http.post(`${f.base}/users/import`).set(f.as(manager.token)).attach('file', Buffer.from(body), 'people.csv').expect(403); // lacks member:import
    const res = await f.http.post(`${f.base}/users/import`).set(f.as(f.owner.token)).attach('file', Buffer.from(body), 'people.csv').expect(200);
    expect(res.body).toMatchObject({ total: 8, invited: 3, skipped: 2, failed: 3 });
    expect(res.body.results.map((r: { row: number; status: string; code?: string }) => [r.row, r.status, r.code ?? null])).toEqual([
      [2, 'invited', null],
      [3, 'invited', null],
      [4, 'skipped', 'DUPLICATE_ROW'],
      [5, 'failed', 'INVALID_EMAIL'],
      [6, 'skipped', 'MEMBER_EXISTS'],
      [7, 'invited', null],
      [8, 'failed', 'INVALID_ROLE'],
      [9, 'failed', 'DEPARTMENT_NOT_FOUND'],
    ]);
    const imp1 = await f.http.get(`${f.base}/users?search=imp1`).set(f.as(admin.token)).expect(200);
    expect(imp1.body.items[0]).toMatchObject({ role: 'MEMBER', status: 'INVITED', jobTitle: 'Lead', department: { name: 'Sales' } });
    expect(f.mail.last('imp2@example.com', 'invitation')).toBeTruthy();

    await f.http.post(`${f.base}/users/import`).set(f.as(f.owner.token)).send({ csv: 'name\nfoo' }).expect(400)
      .expect(({ body: b }) => expect(b.code).toBe('CSV_INVALID'));
  });

  it('removes members (not yourself, not the last owner) and releases leadership', async () => {
    const team = await f.db.team.create({ data: { organizationId: f.orgId, name: 'Leaders', managerUserId: manager.userId } });
    await f.http.delete(`${f.base}/users/${manager.userId}`).set(f.as(manager.token)).expect(403); // lacks member:remove
    await f.http.delete(`${f.base}/users/${admin.userId}`).set(f.as(admin.token)).expect(403)
      .expect(({ body }) => expect(body.code).toBe('CANNOT_MODIFY_SELF'));
    await f.http.delete(`${f.base}/users/${f.owner.userId}`).set(f.as(admin.token)).expect(403);
    await f.http.delete(`${f.base}/users/${manager.userId}`).set(f.as(admin.token)).expect(200);
    expect(f.db.tables.team.find((t) => t.id === team.id)!.managerUserId).toBeNull();
    await f.http.get(`${f.base}/users`).set(f.as(manager.token)).expect(403)
      .expect(({ body }) => expect(body.code).toBe('NOT_A_MEMBER'));
    // The account itself survives.
    expect(f.db.tables.user.some((u) => u.id === manager.userId)).toBe(true);
  });

  it('forbids writes for employees, and reading the directory without member:read', async () => {
    const plain = await f.member('plain@example.com', 'MEMBER');
    await f.http.get(`${f.base}/users`).set(f.as(plain.token)).expect(403);
    await f.http.get(`${f.base}/users/lookup?search=admin`).set(f.as(plain.token)).expect(403);
    await f.http.get(`${f.base}/users/${plain.userId}`).set(f.as(plain.token)).expect(403);
    await f.http.post(`${f.base}/users/invite`).set(f.as(viewer.token)).send({ email: 'z@example.com' }).expect(403);
    await f.http.post(`${f.base}/users`).set(f.as(viewer.token)).send({ email: 'z@example.com', firstName: 'Z', lastName: 'Z' }).expect(403);
    await f.http.patch(`${f.base}/users/${admin.userId}`).set(f.as(viewer.token)).send({ jobTitle: 'x' }).expect(403);
    await f.http.post(`${f.base}/users/${admin.userId}/deactivate`).set(f.as(viewer.token)).expect(403);
  });

  it('audits changes and records activity from events', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.module === 'users');
    expect(new Set(audits.map((a) => a.action))).toEqual(new Set(['CREATE', 'UPDATE', 'DELETE']));
    const roleChange = audits.find((a) => a.action === 'UPDATE' && a.changedFields.includes('role'))!;
    expect(roleChange).toMatchObject({ actorUserId: f.owner.userId, oldValue: { role: 'MEMBER' }, newValue: { role: 'OWNER' } });

    const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId).map((a) => a.description);
    expect(activity).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^invited new\.hire@example\.com as Employee/),
        'new.hire@example.com accepted their invitation',
        'revoked the invitation for pending@example.com',
        'changed the role of viewer@example.com to Organization Owner',
        'changed the role of viewer@example.com to Employee',
        'deactivated viewer@example.com',
        'reactivated viewer@example.com',
        'removed manager@example.com from the organization',
        'sent a password reset to viewer@example.com',
        'created user created@example.com',
      ]),
    );
  });
});
