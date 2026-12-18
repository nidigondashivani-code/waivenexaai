import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MailService } from '../src/shared/services/mail/mail.service.js';
import { createFakePrisma, type FakePrisma } from './support/fake-prisma.js';
import { createMailMock, type MailMock } from './support/mail-mock.js';
import { STRONG_PASSWORD } from './support/auth-harness.js';

const API = '/api/v1';
const EMAIL = 'e2e.user@example.com';

function refreshCookie(res: request.Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  return raw?.find((c) => c.startsWith('wn_refresh='));
}
const cookiePair = (setCookie: string) => setCookie.split(';')[0];

describe('Auth flow (e2e, in-memory Prisma)', () => {
  let app: NestExpressApplication;
  let db: FakePrisma;
  let mail: MailMock;
  let http: ReturnType<typeof request>;

  beforeAll(async () => {
    db = createFakePrisma();
    mail = createMailMock();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(MailService)
      .useValue(mail)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
    configureApp(app, { swagger: false });
    await app.init();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
  });

  let accessToken = '';
  let refresh = '';
  let organizationId = '';

  it('rejects invalid registration payloads with the standard error shape', async () => {
    const res = await http
      .post(`${API}/auth/register`)
      .set('x-request-id', 'test-req-1')
      .send({ name: 'X', email: 'not-an-email', password: 'weak', isAdmin: true });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      statusCode: 400,
      error: 'Bad Request',
      requestId: 'test-req-1',
      code: 'VALIDATION_FAILED',
    });
    expect(res.body.message).toEqual(
      expect.arrayContaining(['property isAdmin should not exist', 'Enter a valid email address.']),
    );
    expect(res.headers['x-request-id']).toBe('test-req-1');
  });

  it('POST /auth/register creates an unverified user and sends an OTP', async () => {
    const res = await http
      .post(`${API}/auth/register`)
      .send({ organization: 'Initial organization', terms: true, confirmPassword: STRONG_PASSWORD, name: 'E2E User', email: 'E2E.User@Example.com ', password: STRONG_PASSWORD });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      user: { email: EMAIL, emailVerified: false },
      verificationRequired: true,
      otp: { expiresInSeconds: 300, resendAvailableInSeconds: 60 },
    });
    expect(mail.lastOtp(EMAIL)).toMatch(/^\d{4}$/);
  });

  it('POST /auth/login is refused until the email is verified', async () => {
    const res = await http.post(`${API}/auth/login`).send({ email: EMAIL, password: STRONG_PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('POST /auth/verify-email verifies and signs in with a scoped httpOnly refresh cookie', async () => {
    const res = await http.post(`${API}/auth/verify-email`).send({ email: EMAIL, code: mail.lastOtp(EMAIL) });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900, user: { emailVerified: true } });
    const cookie = refreshCookie(res)!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth\/refresh/);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Expires=/i); // not rememberMe -> browser-session cookie
  });

  it('POST /auth/login with rememberMe returns an access token and persistent cookie', async () => {
    const res = await http
      .post(`${API}/auth/login`)
      .set('user-agent', 'e2e-browser')
      .send({ email: EMAIL, password: STRONG_PASSWORD, rememberMe: true });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.session.rememberMe).toBe(true);
    const cookie = refreshCookie(res)!;
    expect(cookie).toMatch(/Expires=/i);
    accessToken = res.body.accessToken;
    refresh = cookiePair(cookie);
  });

  it('POST /auth/login rejects a wrong password', async () => {
    const res = await http.post(`${API}/auth/login`).send({ email: EMAIL, password: 'Wrong-Password-9!' });
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ code: 'INVALID_CREDENTIALS', error: 'Unauthorized' });
  });

  it('POST /auth/refresh rotates the cookie; replaying the old one revokes the family', async () => {
    const first = await http.post(`${API}/auth/refresh`).set('Cookie', refresh);
    expect(first.status).toBe(200);
    expect(first.body.accessToken).toEqual(expect.any(String));
    const rotated = cookiePair(refreshCookie(first)!);
    expect(rotated).not.toBe(refresh);

    const replay = await http.post(`${API}/auth/refresh`).set('Cookie', refresh);
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('REFRESH_TOKEN_REUSED');
    expect(refreshCookie(replay)).toMatch(/wn_refresh=;/); // cleared

    const afterTheft = await http.post(`${API}/auth/refresh`).set('Cookie', rotated);
    expect(afterTheft.status).toBe(401);

    // The access token of the revoked session is dead immediately as well.
    const me = await http.get(`${API}/auth/me`).set('Authorization', `Bearer ${first.body.accessToken}`);
    expect(me.status).toBe(401);
  });

  it('POST /auth/refresh without a cookie is 401', async () => {
    const res = await http.post(`${API}/auth/refresh`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('REFRESH_TOKEN_MISSING');
  });

  it('GET /auth/me returns the user after a fresh login + refresh', async () => {
    const login = await http.post(`${API}/auth/login`).send({ email: EMAIL, password: STRONG_PASSWORD });
    const refreshed = await http
      .post(`${API}/auth/refresh`)
      .set('Cookie', cookiePair(refreshCookie(login)!));
    expect(refreshed.status).toBe(200);
    accessToken = refreshed.body.accessToken;

    const me = await http.get(`${API}/auth/me`).set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ user: { email: EMAIL, name: 'E2E User', hasPassword: true }, memberships: [] });
  });

  it('GET /auth/me without a token is 401 (global JwtAuthGuard)', async () => {
    const res = await http.get(`${API}/auth/me`);
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ statusCode: 401, code: 'UNAUTHENTICATED', requestId: expect.any(String) });
  });

  it('POST /organizations makes the caller OWNER; workspace creation is RBAC-guarded', async () => {
    const org = await http
      .post(`${API}/organizations`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Acme Corp', size: 'SIZE_11_50', industry: 'Software' });
    expect(org.status).toBe(201);
    expect(org.body).toMatchObject({ name: 'Acme Corp', slug: 'acme-corp', role: 'OWNER', size: 'SIZE_11_50' });
    organizationId = org.body.id;

    const dup = await http
      .post(`${API}/organizations`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Other', slug: 'acme-corp' });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('SLUG_TAKEN');

    const ws = await http
      .post(`${API}/organizations/${organizationId}/workspaces`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Marketing' });
    expect(ws.status).toBe(201);
    expect(ws.body).toMatchObject({ organizationId, name: 'Marketing', slug: 'marketing' });

    // Demote to VIEWER -> forbidden.
    db.tables.membership[0].role = 'VIEWER';
    const denied = await http
      .post(`${API}/organizations/${organizationId}/workspaces`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ name: 'Sales' });
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('INSUFFICIENT_ROLE');
    db.tables.membership[0].role = 'OWNER';

    const me = await http.get(`${API}/auth/me`).set('Authorization', `Bearer ${accessToken}`);
    expect(me.body.memberships).toHaveLength(1);
    expect(me.body.memberships[0]).toMatchObject({ role: 'OWNER', organization: { slug: 'acme-corp' } });
  });

  it('sessions: list marks current, revoke-others, logout', async () => {
    const list = await http.get(`${API}/auth/sessions`).set('Authorization', `Bearer ${accessToken}`);
    expect(list.status).toBe(200);
    const current = list.body.sessions.filter((s: { current: boolean }) => s.current);
    expect(current).toHaveLength(1);
    expect(list.body.sessions.length).toBeGreaterThanOrEqual(2);

    const others = await http
      .post(`${API}/auth/sessions/revoke-others`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(others.status).toBe(200);
    expect(others.body.revokedCount).toBeGreaterThanOrEqual(1);

    const after = await http.get(`${API}/auth/sessions`).set('Authorization', `Bearer ${accessToken}`);
    expect(after.body.sessions).toHaveLength(1);

    const logout = await http.post(`${API}/auth/logout`).set('Authorization', `Bearer ${accessToken}`);
    expect(logout.status).toBe(200);
    expect(logout.body).toEqual({ success: true });
    expect(refreshCookie(logout)).toMatch(/wn_refresh=;/);

    const me = await http.get(`${API}/auth/me`).set('Authorization', `Bearer ${accessToken}`);
    expect(me.status).toBe(401);
  });

  it('forgot-password + reset-password', async () => {
    const forgot = await http.post(`${API}/auth/forgot-password`).send({ email: EMAIL });
    expect(forgot.status).toBe(200);
    const token = mail.lastResetToken(EMAIL);

    const reset = await http
      .post(`${API}/auth/reset-password`)
      .send({ token, password: 'Brand-New-Secret-77!' });
    expect(reset.status).toBe(200);

    const login = await http.post(`${API}/auth/login`).send({ email: EMAIL, password: 'Brand-New-Secret-77!' });
    expect(login.status).toBe(200);
  });

  it('POST /auth/password-strength mirrors the policy', async () => {
    const weak = await http.post(`${API}/auth/password-strength`).send({ password: 'Password123!' });
    expect(weak.status).toBe(200);
    expect(weak.body).toMatchObject({ score: 0, valid: false, checks: { notCommon: false } });

    const strong = await http
      .post(`${API}/auth/password-strength`)
      .send({ password: 'correct Horse battery Staple 9!', email: EMAIL });
    expect(strong.body).toMatchObject({ score: 4, valid: true, label: 'very-strong' });
  });

  it('OAuth: providers list is empty and disabled providers 404', async () => {
    const providers = await http.get(`${API}/auth/oauth/providers`);
    expect(providers.body).toEqual({ providers: [] });
    const google = await http.get(`${API}/auth/oauth/google`);
    expect(google.status).toBe(404);
    expect(google.body.code).toBe('OAUTH_PROVIDER_DISABLED');
  });

  it('CORS allows the frontend origin with credentials', async () => {
    const res = await http
      .options(`${API}/auth/login`)
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'POST');
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });
});
