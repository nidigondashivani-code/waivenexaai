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

describe('Registration with email OTP (e2e, in-memory Prisma)', () => {
  let app: NestExpressApplication;
  let db: FakePrisma;
  let mail: MailMock;
  let http: ReturnType<typeof request>;

  const ipLimit = process.env.THROTTLE_AUTH_LIMIT;
  beforeAll(async () => {
    // Every request comes from one IP here; lift the per-IP limit so the per-email limits are what's tested.
    process.env.THROTTLE_AUTH_LIMIT = '1000';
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
    if (ipLimit === undefined) delete process.env.THROTTLE_AUTH_LIMIT;
    else process.env.THROTTLE_AUTH_LIMIT = ipLimit;
  });

  const body = (email: string, extra: Record<string, unknown> = {}) => ({
    name: 'Asha Rao',
    organization: 'Acme Inc', // optional, still accepted from older clients
    email,
    password: STRONG_PASSWORD,
    confirmPassword: STRONG_PASSWORD,
    terms: true,
    ...extra,
  });
  const tokensFor = (email: string) => {
    const user = db.tables.user.find((u: { email: string }) => u.email === email);
    return db.tables.emailVerificationToken.filter((t: { userId: string }) => t.userId === user?.id);
  };
  const wrong = (code: string) => (code === '0000' ? '1111' : '0000');

  it.each([
    ['terms not accepted', { terms: false }, 'You must accept the Terms and Conditions.'],
    ['passwords that differ', { confirmPassword: 'Different-Pass-1!' }, 'Passwords do not match.'],
    ['a missing confirmation', { confirmPassword: '' }, 'Confirm password is required.'],
    ['a password shorter than 8', { password: 'Ab1!xyz', confirmPassword: 'Ab1!xyz' }, 'Password must contain at least 8 characters.'],
    ['a password without an uppercase letter', { password: 'abcdefg1!', confirmPassword: 'abcdefg1!' }, 'Password must contain at least one uppercase letter.'],
    ['a password without a lowercase letter', { password: 'ABCDEFG1!', confirmPassword: 'ABCDEFG1!' }, 'Password must contain at least one lowercase letter.'],
    ['a password without a number', { password: 'Abcdefgh!', confirmPassword: 'Abcdefgh!' }, 'Password must contain at least one number.'],
    ['a password without a special character', { password: 'Abcdefgh1', confirmPassword: 'Abcdefgh1' }, 'Password must contain at least one special character.'],
    ['a whitespace-only name', { name: '   ' }, 'Full name is required.'],
    ['an invalid email', { email: 'not-an-email' }, 'Enter a valid email address.'],
  ])('rejects %s with 400 and the same message as the form', async (_label, extra, message) => {
    const res = await http.post(`${API}/auth/register`).send(body('rules@example.com', extra));
    expect(res.status).toBe(400);
    expect([res.body.message].flat()).toContain(message);
    expect(db.tables.user.find((u: { email: string }) => u.email === 'rules@example.com')).toBeUndefined();
  });

  it('accepts the four-field form without an organization', async () => {
    const { organization: _omit, ...fields } = body('no-org@example.com');
    const res = await http.post(`${API}/auth/register`).send(fields);
    expect(res.status).toBe(201);
    const user = db.tables.user.find((u: { email: string }) => u.email === 'no-org@example.com');
    expect(user?.pendingOrganization ?? null).toBeNull();
  });

  it('stores only a keyed hash of a 4-digit code that expires in 5 minutes', async () => {
    const res = await http.post(`${API}/auth/register`).send(body('hash@example.com')).expect(201);
    expect(res.body.otp).toEqual({ expiresInSeconds: 300, resendAvailableInSeconds: 60 });
    expect(JSON.stringify(res.body)).not.toContain(mail.lastOtp('hash@example.com'));
    const [token] = tokensFor('hash@example.com');
    expect(token.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(token.codeHash).not.toContain(mail.lastOtp('hash@example.com'));
    expect((token.expiresAt.getTime() - token.createdAt.getTime()) / 1000).toBeCloseTo(300, -1);
  });

  it('POST /auth/verify-otp verifies once, signs in, and refuses a replay', async () => {
    await http.post(`${API}/auth/register`).send(body('replay@example.com')).expect(201);
    const code = mail.lastOtp('replay@example.com');
    const ok = await http.post(`${API}/auth/verify-otp`).send({ email: 'replay@example.com', code }).expect(200);
    expect(ok.body.user).toMatchObject({ email: 'replay@example.com', emailVerified: true });
    // No organization or role is granted by sign-up: the onboarding wizard creates the organization.
    const me = await http.get(`${API}/auth/me`).set('Authorization', `Bearer ${ok.body.accessToken}`).expect(200);
    expect(me.body.memberships).toEqual([]);
    expect(me.body.user.appRole ?? null).toBeNull();
    const replay = await http.post(`${API}/auth/verify-otp`).send({ email: 'replay@example.com', code });
    expect(replay.status).toBe(400);
    // A verified account can no longer be re-registered.
    const dup = await http.post(`${API}/auth/register`).send(body('replay@example.com'));
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('EMAIL_TAKEN');
  });

  it('a resent code invalidates the previous one', async () => {
    await http.post(`${API}/auth/register`).send(body('resend@example.com')).expect(201);
    const first = mail.lastOtp('resend@example.com');
    const cooled = await http.post(`${API}/auth/resend-otp`).send({ email: 'resend@example.com' });
    expect(cooled.status).toBe(429);
    for (const t of tokensFor('resend@example.com')) t.createdAt = new Date(Date.now() - 61_000);
    await http.post(`${API}/auth/resend-otp`).send({ email: 'resend@example.com' }).expect(200);
    const second = mail.lastOtp('resend@example.com');
    expect(second).not.toBe(first);
    const old = await http.post(`${API}/auth/verify-otp`).send({ email: 'resend@example.com', code: first });
    expect(old.status).toBe(400);
    await http.post(`${API}/auth/verify-otp`).send({ email: 'resend@example.com', code: second }).expect(200);
  });

  it('an expired code is refused with OTP_EXPIRED', async () => {
    await http.post(`${API}/auth/register`).send(body('expired@example.com')).expect(201);
    for (const t of tokensFor('expired@example.com')) t.expiresAt = new Date(Date.now() - 1000);
    const res = await http.post(`${API}/auth/verify-otp`).send({ email: 'expired@example.com', code: mail.lastOtp('expired@example.com') });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('OTP_EXPIRED');
  });

  it('locks the code after 5 wrong attempts, even if the right code follows', async () => {
    await http.post(`${API}/auth/register`).send(body('locked@example.com')).expect(201);
    const code = mail.lastOtp('locked@example.com');
    const statuses: number[] = [];
    for (let i = 0; i < 5; i++) {
      statuses.push((await http.post(`${API}/auth/verify-otp`).send({ email: 'locked@example.com', code: wrong(code) })).status);
    }
    expect(statuses).toEqual([400, 400, 400, 400, 429]);
    const right = await http.post(`${API}/auth/verify-otp`).send({ email: 'locked@example.com', code });
    expect(right.status).toBe(429);
  });

  it('an unverified sign-up cannot sign in', async () => {
    await http.post(`${API}/auth/register`).send(body('pending@example.com')).expect(201);
    const res = await http.post(`${API}/auth/login`).send({ email: 'pending@example.com', password: STRONG_PASSWORD });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('limits code requests per email across sign-ups and resends', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      statuses.push((await http.post(`${API}/auth/register`).send(body('flood@example.com'))).status);
    }
    expect(statuses.slice(0, 5).every((s) => s === 201 || s === 429)).toBe(true);
    expect(statuses[5]).toBe(429);
  });
});
