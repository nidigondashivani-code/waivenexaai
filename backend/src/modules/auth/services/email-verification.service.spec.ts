import { beforeEach, describe, expect, it } from '@jest/globals';
import { createAuthHarness, META, STRONG_PASSWORD } from '../../../../test/support/auth-harness.js';

const EMAIL = 'grace@example.com';

describe('EmailVerificationService (OTP)', () => {
  let h: ReturnType<typeof createAuthHarness>;

  beforeEach(async () => {
    h = createAuthHarness();
    await h.auth.register({ name: 'Grace Hopper', email: EMAIL, password: STRONG_PASSWORD });
  });

  const wrongCode = (code: string) => (code === '000000' ? '111111' : '000000');

  it('verifies a correct code, marks the user verified and consumes the code', async () => {
    const code = h.mail.lastOtp(EMAIL);
    const user = await h.emailVerification.verify(EMAIL, code);
    expect(user.emailVerifiedAt).toBeInstanceOf(Date);
    expect(h.db.tables.emailVerificationToken[0].consumedAt).toBeInstanceOf(Date);
    await expect(h.emailVerification.verify(EMAIL, code)).rejects.toMatchObject({
      response: { code: 'EMAIL_ALREADY_VERIFIED' },
    });
  });

  it('verify-email signs the user in', async () => {
    const issued = await h.auth.verifyEmail(EMAIL, h.mail.lastOtp(EMAIL), META);
    expect(issued.body.accessToken).toBeTruthy();
    expect(issued.body.user.emailVerified).toBe(true);
  });

  it('rejects an expired code', async () => {
    h.db.tables.emailVerificationToken[0].expiresAt = new Date(Date.now() - 1);
    await expect(h.emailVerification.verify(EMAIL, h.mail.lastOtp(EMAIL))).rejects.toMatchObject({
      status: 400,
      response: { code: 'OTP_EXPIRED' },
    });
  });

  it('expires after OTP_TTL_MINUTES (10 min)', () => {
    const { expiresAt, createdAt } = h.db.tables.emailVerificationToken[0];
    const minutes = (expiresAt.getTime() - createdAt.getTime()) / 60_000;
    expect(minutes).toBeGreaterThan(9.9);
    expect(minutes).toBeLessThanOrEqual(10.01);
  });

  it('counts wrong attempts and locks the code after 5', async () => {
    const code = h.mail.lastOtp(EMAIL);
    const bad = wrongCode(code);
    for (let remaining = 4; remaining >= 1; remaining--) {
      await expect(h.emailVerification.verify(EMAIL, bad)).rejects.toMatchObject({
        status: 400,
        response: { code: 'OTP_INVALID', details: { remainingAttempts: remaining } },
      });
    }
    await expect(h.emailVerification.verify(EMAIL, bad)).rejects.toMatchObject({
      status: 429,
      response: { code: 'OTP_ATTEMPTS_EXCEEDED' },
    });
    // Even the right code no longer works.
    await expect(h.emailVerification.verify(EMAIL, code)).rejects.toMatchObject({
      response: { code: 'OTP_ATTEMPTS_EXCEEDED' },
    });
    expect(h.db.tables.emailVerificationToken[0].attempts).toBe(5);
    expect(h.db.tables.user[0].emailVerifiedAt).toBeNull();
  });

  it('enforces the 60s resend cooldown, then replaces the old code', async () => {
    const firstCode = h.mail.lastOtp(EMAIL);
    await expect(h.auth.resendOtp(EMAIL)).rejects.toMatchObject({
      status: 429,
      response: { code: 'OTP_RESEND_COOLDOWN' },
    });

    h.db.tables.emailVerificationToken[0].createdAt = new Date(Date.now() - 61_000);
    const res = await h.auth.resendOtp(EMAIL);
    expect(res.resendAvailableInSeconds).toBe(60);
    expect(h.mail.sendVerificationOtp).toHaveBeenCalledTimes(2);
    expect(h.db.tables.emailVerificationToken).toHaveLength(1);

    const secondCode = h.mail.lastOtp(EMAIL);
    if (secondCode !== firstCode) {
      await expect(h.emailVerification.verify(EMAIL, firstCode)).rejects.toMatchObject({
        response: { code: 'OTP_INVALID' },
      });
    }
    await expect(h.emailVerification.verify(EMAIL, secondCode)).resolves.toBeDefined();
  });

  it('resend for unknown emails answers generically without sending', async () => {
    const res = await h.auth.resendOtp('nobody@example.com');
    expect(res.message).toMatch(/If the account exists/);
    expect(h.mail.sendVerificationOtp).toHaveBeenCalledTimes(1);
  });
});
