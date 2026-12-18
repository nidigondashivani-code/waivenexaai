import { beforeEach, describe, expect, it } from '@jest/globals';
import { createAuthHarness, META, STRONG_PASSWORD } from '../../../../test/support/auth-harness.js';
import { sha256 } from '#common/services/security/crypto.js';

const EMAIL = 'ada@example.com';

describe('AuthService', () => {
  let h: ReturnType<typeof createAuthHarness>;

  beforeEach(() => {
    h = createAuthHarness();
  });

  async function registerAndVerify(email = EMAIL) {
    await h.auth.register({ name: 'Ada Lovelace', email, password: STRONG_PASSWORD });
    return h.auth.verifyEmail(email, h.mail.lastOtp(email), META);
  }

  describe('register', () => {
    it('creates an unverified user with a hashed password and emails an OTP', async () => {
      const res = await h.auth.register({ name: 'Ada Lovelace', email: EMAIL, password: STRONG_PASSWORD });

      expect(res.verificationRequired).toBe(true);
      expect(res.user).toMatchObject({ email: EMAIL, emailVerified: false, hasPassword: true });
      expect(res.otp).toEqual({ expiresInSeconds: 300, resendAvailableInSeconds: 60 });

      const [user] = h.db.tables.user;
      expect(user.passwordHash).toMatch(/^scrypt\$/);
      expect(user.passwordHash).not.toContain(STRONG_PASSWORD);
      expect(user.emailVerifiedAt).toBeNull();

      expect(h.mail.sendVerificationOtp).toHaveBeenCalledTimes(1);
      const code = h.mail.lastOtp(EMAIL);
      expect(code).toMatch(/^\d{4}$/);
      const [token] = h.db.tables.emailVerificationToken;
      expect(token.codeHash).not.toContain(code);
    });

    it('replaces an unverified pending sign-up instead of letting it squat the address', async () => {
      await h.auth.register({ name: 'Ada', email: EMAIL, password: STRONG_PASSWORD });
      const first = h.db.tables.user[0].id;
      await h.auth.register({ name: 'Ada 2', email: EMAIL, password: STRONG_PASSWORD });
      expect(h.db.tables.user).toHaveLength(1);
      expect(h.db.tables.user[0]).toMatchObject({ name: 'Ada 2', emailVerifiedAt: null });
      expect(h.db.tables.user[0].id).not.toBe(first);
    });

    it('rejects a duplicate of a verified account with 409 EMAIL_TAKEN', async () => {
      await registerAndVerify();
      await expect(
        h.auth.register({ name: 'Ada 2', email: EMAIL, password: STRONG_PASSWORD }),
      ).rejects.toMatchObject({ status: 409, response: { code: 'EMAIL_TAKEN' } });
    });
  });

  describe('login', () => {
    it('returns an access token + refresh token and creates a session', async () => {
      await registerAndVerify();
      const issued = await h.auth.login({ email: EMAIL, password: STRONG_PASSWORD }, META);

      expect(issued.body.tokenType).toBe('Bearer');
      expect(issued.body.expiresIn).toBe(900);
      const claims = h.jwt.decode(issued.body.accessToken) as Record<string, unknown>;
      expect(claims).toMatchObject({ sub: issued.body.user.id, sid: issued.body.session.id, email: EMAIL });
      expect(issued.refreshToken.length).toBeGreaterThanOrEqual(40);

      const session = h.db.tables.session.find((s) => s.id === issued.body.session.id)!;
      expect(session).toMatchObject({ ip: META.ip, userAgent: META.userAgent, rememberMe: false });
      // Refresh token is stored hashed only.
      expect(h.db.tables.refreshToken.some((t) => t.tokenHash === sha256(issued.refreshToken))).toBe(true);
      expect(h.db.tables.refreshToken.some((t) => t.tokenHash === issued.refreshToken)).toBe(false);
    });

    it('rememberMe extends the refresh lifetime to 30 days (1 day otherwise)', async () => {
      await registerAndVerify();
      const day = 86_400_000;
      const short = await h.auth.login({ email: EMAIL, password: STRONG_PASSWORD }, META);
      const long = await h.auth.login({ email: EMAIL, password: STRONG_PASSWORD, rememberMe: true }, META);

      const shortMs = short.refreshExpiresAt.getTime() - Date.now();
      const longMs = long.refreshExpiresAt.getTime() - Date.now();
      expect(shortMs).toBeGreaterThan(day - 60_000);
      expect(shortMs).toBeLessThanOrEqual(day);
      expect(longMs).toBeGreaterThan(30 * day - 60_000);
      expect(short.rememberMe).toBe(false);
      expect(long.rememberMe).toBe(true);
    });

    it('rejects a wrong password with 401 INVALID_CREDENTIALS', async () => {
      await registerAndVerify();
      await expect(h.auth.login({ email: EMAIL, password: 'Wrong-Password-1!' }, META)).rejects.toMatchObject({
        status: 401,
        response: { code: 'INVALID_CREDENTIALS' },
      });
    });

    it('rejects an unknown email with the same 401', async () => {
      await expect(
        h.auth.login({ email: 'nobody@example.com', password: STRONG_PASSWORD }, META),
      ).rejects.toMatchObject({ status: 401, response: { code: 'INVALID_CREDENTIALS' } });
    });

    it('blocks unverified users with 403 EMAIL_NOT_VERIFIED (only after the password is correct)', async () => {
      await h.auth.register({ name: 'Ada', email: EMAIL, password: STRONG_PASSWORD });
      await expect(h.auth.login({ email: EMAIL, password: STRONG_PASSWORD }, META)).rejects.toMatchObject({
        status: 403,
        response: { code: 'EMAIL_NOT_VERIFIED' },
      });
      await expect(h.auth.login({ email: EMAIL, password: 'Wrong-Password-1!' }, META)).rejects.toMatchObject({
        status: 401,
      });
      expect(h.db.tables.session).toHaveLength(0);
    });
  });

  describe('refresh', () => {
    it('rotates the refresh token on every use', async () => {
      const first = await registerAndVerify();
      const second = await h.auth.refresh(first.refreshToken, META);
      const third = await h.auth.refresh(second.refreshToken, META);

      expect(new Set([first.refreshToken, second.refreshToken, third.refreshToken]).size).toBe(3);
      expect(third.body.session.id).toBe(first.body.session.id); // same family
      const tokens = h.db.tables.refreshToken.filter((t) => t.sessionId === first.body.session.id);
      expect(tokens).toHaveLength(3);
      expect(tokens.filter((t) => t.rotatedAt === null)).toHaveLength(1);
      expect(tokens[0].replacedById).toBe(tokens[1].id);
    });

    it('detects reuse of a rotated token and revokes the whole family', async () => {
      const first = await registerAndVerify();
      const second = await h.auth.refresh(first.refreshToken, META);

      await expect(h.auth.refresh(first.refreshToken, META)).rejects.toMatchObject({
        status: 401,
        response: { code: 'REFRESH_TOKEN_REUSED' },
      });

      const session = h.db.tables.session.find((s) => s.id === first.body.session.id)!;
      expect(session.revokedAt).toBeInstanceOf(Date);
      expect(session.revokedReason).toBe('REFRESH_TOKEN_REUSE');
      // The legitimate latest token is now dead too.
      await expect(h.auth.refresh(second.refreshToken, META)).rejects.toMatchObject({ status: 401 });
      expect(await h.sessions.isActive(session.id, session.userId)).toBe(false);
    });

    it('rejects unknown and expired tokens', async () => {
      await expect(h.auth.refresh('not-a-real-token', META)).rejects.toMatchObject({
        response: { code: 'REFRESH_TOKEN_INVALID' },
      });
      const issued = await registerAndVerify();
      h.db.tables.session[0].expiresAt = new Date(Date.now() - 1000);
      await expect(h.auth.refresh(issued.refreshToken, META)).rejects.toMatchObject({
        response: { code: 'SESSION_EXPIRED' },
      });
    });
  });

  describe('logout', () => {
    it('revokes the current session and its refresh tokens only', async () => {
      const a = await registerAndVerify();
      const b = await h.auth.login({ email: EMAIL, password: STRONG_PASSWORD }, META);

      await h.auth.logout(a.body.session.id);

      expect(await h.sessions.isActive(a.body.session.id, a.body.user.id)).toBe(false);
      expect(await h.sessions.isActive(b.body.session.id, b.body.user.id)).toBe(true);
      await expect(h.auth.refresh(a.refreshToken, META)).rejects.toMatchObject({
        response: { code: 'SESSION_REVOKED' },
      });
      await expect(h.auth.refresh(b.refreshToken, META)).resolves.toBeDefined();
    });
  });

  describe('sessions', () => {
    it('lists active sessions marking the current one and revokes others', async () => {
      const a = await registerAndVerify();
      await h.auth.login({ email: EMAIL, password: STRONG_PASSWORD }, META);
      await h.auth.login({ email: EMAIL, password: STRONG_PASSWORD }, META);

      const list = await h.sessions.listActive(a.body.user.id, a.body.session.id);
      expect(list).toHaveLength(3);
      expect(list.filter((s) => s.current).map((s) => s.id)).toEqual([a.body.session.id]);

      const revoked = await h.sessions.revokeAll(a.body.user.id, 'REVOKE_OTHERS', a.body.session.id);
      expect(revoked).toBe(2);
      const after = await h.sessions.listActive(a.body.user.id, a.body.session.id);
      expect(after.map((s) => s.id)).toEqual([a.body.session.id]);
    });

    it("cannot revoke someone else's session", async () => {
      const a = await registerAndVerify();
      const b = await registerAndVerify('bob@example.com');
      await expect(h.sessions.revokeOwn(a.body.user.id, b.body.session.id)).rejects.toMatchObject({ status: 404 });
    });
  });

  describe('me', () => {
    it('returns the user and memberships with permissions', async () => {
      const a = await registerAndVerify();
      const org = await h.db.organization.create({ data: { name: 'Acme', slug: 'acme' } });
      await h.db.membership.create({ data: { userId: a.body.user.id, organizationId: org.id, role: 'ADMIN' } });

      const me = await h.auth.me(a.body.user.id);
      expect(me.user).toMatchObject({ email: EMAIL, emailVerified: true });
      expect(me.memberships).toHaveLength(1);
      expect(me.memberships[0]).toMatchObject({ role: 'ADMIN', organization: { slug: 'acme' } });
      expect(me.memberships[0].permissions).toContain('workspace:create');
      expect(me.memberships[0].permissions).not.toContain('billing:manage');
    });
  });
});
