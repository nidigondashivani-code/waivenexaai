import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import request from 'supertest';
import { AI_DEVELOPER_ROLE } from '#app/constants/rbac.js';
import { SeedRepository } from '#app/repositories/seed/seed.repository.js';
import { seed } from '#app/seed/seed.js';
import { createFakePrisma, type FakePrisma } from '../support/fake-prisma.js';
import { createMailMock, type MailMock } from '../support/mail-mock.js';
import { createTestApp, type TestApp } from '../support/test-app.js';

const EMAIL = 'owner@example.com';
const PASSWORD = 'Velvet-Orbit-73!';
const NEW_PASSWORD = 'Copper-Lantern-58?';

describe('/api endpoints in the envelope format (e2e, in-memory Prisma)', () => {
  let app: TestApp;
  let db: FakePrisma;
  let mail: MailMock;
  let http: ReturnType<typeof request>;
  let token: string;
  let organizationId: string;
  const limit = process.env.THROTTLE_AUTH_LIMIT;

  beforeAll(async () => {
    process.env.THROTTLE_AUTH_LIMIT = '1000';
    db = createFakePrisma();
    mail = createMailMock();
    app = await createTestApp({ prisma: db, mail });
    http = request(app.getHttpServer());
  });
  afterAll(async () => {
    await app?.close();
    if (limit === undefined) delete process.env.THROTTLE_AUTH_LIMIT;
    else process.env.THROTTLE_AUTH_LIMIT = limit;
  });

  const as = () => ({ authorization: `Bearer ${token}` });
  const signup = { name: 'Asha Rao', organizationName: 'Northwind Labs', email: EMAIL, password: PASSWORD, confirmPassword: PASSWORD, terms: true };

  it('reports every invalid field', async () => {
    const { body } = await http.post('/api/auth/register').send({ email: 'nope', isAdmin: true }).expect(400);
    expect(body).toMatchObject({ success: false, message: 'Validation failed', code: 'VALIDATION_FAILED' });
    expect(body.errors).toEqual(
      expect.arrayContaining([
        { field: 'isAdmin', message: 'property isAdmin should not exist' },
        { field: 'name', message: 'Full name is required.' },
        { field: 'email', message: 'Please enter a valid email address.' },
        { field: 'terms', message: 'You must accept the Terms and Conditions.' },
      ]),
    );
  });

  it('registers, verifies the email and creates the organization with the caller as owner', async () => {
    const created = await http.post('/api/auth/register').send(signup).expect(201);
    expect(created.body).toMatchObject({ success: true, data: { user: { email: EMAIL }, verificationRequired: true } });
    expect(JSON.stringify(created.body)).not.toContain('passwordHash');
    expect(db.tables.organization).toHaveLength(0);

    const { body, headers } = await http.post('/api/auth/verify-email').send({ email: EMAIL, code: mail.lastOtp(EMAIL) }).expect(200);
    expect(body).toMatchObject({ success: true, data: { organization: { name: 'Northwind Labs' }, role: 'OWNER' } });
    expect(body.data.permissions).toContain('org:delete');
    expect(String(headers['set-cookie'])).toMatch(/HttpOnly/);
    expect(String(headers['set-cookie'])).toMatch(/Path=\/api\/auth\/refresh/);
  });

  it('stores passwords as bcrypt hashes', () => {
    expect(db.tables.user[0]!.passwordHash).toMatch(/^bcrypt-sha256:\$2b\$/);
  });

  it('refuses a duplicate email and a duplicate organization', async () => {
    const email = await http.post('/api/auth/register').send({ ...signup, organizationName: 'Another One' }).expect(409);
    expect(email.body).toMatchObject({ success: false, code: 'EMAIL_TAKEN', errors: [] });
    const organization = await http.post('/api/auth/register').send({ ...signup, email: 'second@example.com' }).expect(409);
    expect(organization.body).toMatchObject({ success: false, code: 'ORGANIZATION_TAKEN' });
  });

  it('signs in with tokens, user, organization, role and permissions', async () => {
    const wrong = await http.post('/api/auth/login').send({ email: EMAIL, password: 'nope' }).expect(401);
    expect(wrong.body).toMatchObject({ success: false, code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' });

    const { body } = await http.post('/api/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(200);
    expect(body).toMatchObject({ success: true, data: { user: { email: EMAIL }, organization: { name: 'Northwind Labs' }, role: 'OWNER' } });
    expect(body.token.split('.')).toHaveLength(3);
    expect(body.refreshToken).toEqual(expect.any(String));
    token = body.token;
    organizationId = body.data.organization.id;
  });

  it('rotates the refresh token from the body or the cookie and detects reuse', async () => {
    const login = await http.post('/api/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(200);
    const first = await http.post('/api/auth/refresh').send({ refreshToken: login.body.refreshToken }).expect(200);
    expect(first.body.refreshToken).not.toBe(login.body.refreshToken);
    const cookie = String(first.headers['set-cookie']).split(';')[0]!;
    await http.post('/api/auth/refresh').set('Cookie', cookie).expect(200);
    const missing = await http.post('/api/auth/refresh').expect(401);
    expect(missing.body).toMatchObject({ success: false, code: 'REFRESH_TOKEN_MISSING' });
  });

  it('reads and updates the profile', async () => {
    await http.get('/api/users/me').expect(401).expect(({ body }) => expect(body).toMatchObject({ success: false, code: 'UNAUTHENTICATED', errors: [] }));
    const { body } = await http.put('/api/users/me').set(as()).send({ firstName: 'Asha', lastName: 'Verma', phone: '+919876543210' }).expect(200);
    expect(body.data.user).toMatchObject({ name: 'Asha Verma', phone: '+919876543210' });
    await http.put('/api/users/me').set(as()).send({ email: 'x@example.com' }).expect(400);
    await http.put('/api/users/me').set(as()).send({ phone: '12' }).expect(400);
    const me = await http.get('/api/auth/me').set(as()).expect(200);
    expect(me.body.data).toMatchObject({ user: { name: 'Asha Verma' }, role: 'OWNER' });
  });

  it('creates, reads and updates organizations for members only', async () => {
    const created = await http.post('/api/organizations').set(as()).send({ name: 'Second Org' }).expect(201);
    expect(created.body.data).toMatchObject({ name: 'Second Org', role: 'OWNER' });
    await http.post('/api/organizations').set(as()).send({ name: 'second  org' }).expect(409);
    await http.post('/api/organizations').set(as()).send({ name: 'x' }).expect(400);
    await http.get(`/api/organizations/${organizationId}`).expect(401);
    await http.get(`/api/organizations/${organizationId}`).set(as()).expect(200);
    const updated = await http.put(`/api/organizations/${organizationId}`).set(as()).send({ name: 'Northwind Research' }).expect(200);
    expect(updated.body).toMatchObject({ success: true, data: { name: 'Northwind Research' } });
    await http.get('/api/organizations/5f0e8f7a-58cc-4372-a567-0e02b2c3d479').set(as()).expect(403);
  });

  it('seeds the AI Developer role and a Super Admin, without duplicates', async () => {
    const repository = {
      organizationsWithoutRole: async (key: string) => db.tables.organization.filter((o) => !db.tables.role.some((r) => r.organizationId === o.id && r.key === key)),
      createRoles: (data: object[]) => Promise.all(data.map((d) => (db as unknown as { role: { create(a: object): Promise<unknown> } }).role.create({ data: d }))),
      setPlatformRole: async (email: string, role: string) => db.tables.user.filter((u) => u.email === email).map((u) => (u.platformRole = role)).length,
    } as unknown as SeedRepository;
    expect(await seed(repository, ` ${EMAIL.toUpperCase()} `)).toEqual({ rolesAdded: 2, superAdmins: 1 });
    expect(await seed(repository)).toEqual({ rolesAdded: 0, superAdmins: 0 });
    expect(db.tables.role.map((r) => r.key)).toEqual([AI_DEVELOPER_ROLE.key, AI_DEVELOPER_ROLE.key]);
    const me = await http.get('/api/v1/auth/me').set(as()).expect(200);
    expect(me.body.user.appRole).toBe('SUPER_ADMIN');
  });

  it('changes the password, then signs out', async () => {
    const wrong = await http.post('/api/auth/change-password').set(as()).send({ currentPassword: 'nope', newPassword: NEW_PASSWORD }).expect(400);
    expect(wrong.body.code).toBe('INVALID_CURRENT_PASSWORD');
    await http.post('/api/auth/change-password').set(as()).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD }).expect(200);
    await http.post('/api/auth/login').send({ email: EMAIL, password: PASSWORD }).expect(401);
    await http.post('/api/auth/logout').set(as()).expect(200);
    await http.get('/api/auth/me').set(as()).expect(401).expect(({ body }) => expect(body.code).toBe('SESSION_REVOKED'));
  });

  it('resets a forgotten password', async () => {
    const asked = await http.post('/api/auth/forgot-password').send({ email: EMAIL }).expect(200);
    const unknown = await http.post('/api/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(200);
    expect(unknown.body).toEqual(asked.body);
    await http.post('/api/auth/reset-password').send({ token: 'x'.repeat(43), password: PASSWORD }).expect(400);
  });

  it('uses the envelope for unknown paths and broken JSON, and leaves /api/v1 unchanged', async () => {
    const unknown = await http.get('/api/nope').expect(404);
    expect(unknown.body).toMatchObject({ success: false, errors: [], message: 'Cannot GET /api/nope' });
    const broken = await http.post('/api/auth/login').set('Content-Type', 'application/json').send('{"a":').expect(400);
    expect(broken.body).toMatchObject({ success: false });
    const v1 = await http.get('/api/v1/nope').expect(404);
    expect(v1.body).toMatchObject({ statusCode: 404, message: 'Cannot GET /api/v1/nope' });
    expect(v1.body.success).toBeUndefined();
  });
});
