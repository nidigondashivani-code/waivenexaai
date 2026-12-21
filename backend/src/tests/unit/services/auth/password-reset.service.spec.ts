import { beforeEach, describe, expect, it } from '@jest/globals';
import { createAuthHarness, META, STRONG_PASSWORD } from '../../../support/auth-harness.js';
import { FORGOT_PASSWORD_MESSAGE } from '#app/services/auth/password-reset.service.js';
import { sha256 } from '#app/utils/crypto.js';

const EMAIL = 'alan@example.com';
const NEW_PASSWORD = 'Quantum-Teapot-58#';

describe('PasswordResetService', () => {
  let h: ReturnType<typeof createAuthHarness>;

  beforeEach(async () => {
    h = createAuthHarness();
    await h.auth.register({ name: 'Alan Turing', email: EMAIL, password: STRONG_PASSWORD });
    await h.auth.verifyEmail(EMAIL, h.mail.lastOtp(EMAIL), META);
  });

  it('invalidates a failed submission without revealing account existence', async () => {
    h.mail.sendPasswordReset.mockRejectedValueOnce(new Error('submission failed'));
    const response = await h.passwordReset.request(EMAIL);
    expect(response).toEqual(await h.passwordReset.request('absent@example.com'));
    expect(h.db.tables.passwordResetToken[0].usedAt).toBeTruthy();
  });

  it('emails a single-use link, stores only the hash, expires in 30 minutes', async () => {
    const res = await h.passwordReset.request(EMAIL);
    expect(res.message).toBe(FORGOT_PASSWORD_MESSAGE);
    const token = h.mail.lastResetToken(EMAIL);
    const [row] = h.db.tables.passwordResetToken;
    expect(row.tokenHash).toBe(sha256(token));
    const minutes = (row.expiresAt.getTime() - row.createdAt.getTime()) / 60_000;
    expect(Math.round(minutes)).toBe(30);
    expect(h.mail.sendPasswordReset.mock.calls[0][0].resetUrl).toMatch(
      /^http:\/\/localhost:3000\/reset-password\?token=/,
    );
  });

  it('answers identically for unknown emails and sends nothing', async () => {
    const res = await h.passwordReset.request('ghost@example.com');
    expect(res.message).toBe(FORGOT_PASSWORD_MESSAGE);
    expect(h.mail.sendPasswordReset).not.toHaveBeenCalled();
  });

  it('resets the password, consumes the token and revokes every session', async () => {
    const s1 = await h.auth.login({ email: EMAIL, password: STRONG_PASSWORD }, META);
    await h.passwordReset.request(EMAIL);
    const token = h.mail.lastResetToken(EMAIL);

    await h.passwordReset.reset(token, NEW_PASSWORD);

    expect(h.db.tables.session.every((s) => s.revokedAt instanceof Date)).toBe(true);
    await expect(h.auth.refresh(s1.refreshToken, META)).rejects.toMatchObject({ status: 401 });
    await expect(h.auth.login({ email: EMAIL, password: STRONG_PASSWORD }, META)).rejects.toMatchObject({
      status: 401,
    });
    await expect(h.auth.login({ email: EMAIL, password: NEW_PASSWORD }, META)).resolves.toBeDefined();

    await expect(h.passwordReset.reset(token, 'Another-Fine-Pass-12!')).rejects.toMatchObject({
      response: { code: 'RESET_TOKEN_INVALID' },
    });
  });

  it('rejects expired tokens', async () => {
    await h.passwordReset.request(EMAIL);
    const token = h.mail.lastResetToken(EMAIL);
    h.db.tables.passwordResetToken[0].expiresAt = new Date(Date.now() - 1);
    await expect(h.passwordReset.reset(token, NEW_PASSWORD)).rejects.toMatchObject({
      response: { code: 'RESET_TOKEN_EXPIRED' },
    });
  });

  it('only the newest link is valid', async () => {
    await h.passwordReset.request(EMAIL);
    const old = h.mail.lastResetToken(EMAIL);
    await h.passwordReset.request(EMAIL);
    await expect(h.passwordReset.reset(old, NEW_PASSWORD)).rejects.toMatchObject({
      response: { code: 'RESET_TOKEN_INVALID' },
    });
    await expect(h.passwordReset.reset(h.mail.lastResetToken(EMAIL), NEW_PASSWORD)).resolves.toBeDefined();
  });

  it('enforces the password policy including the email check, without burning the token', async () => {
    await h.passwordReset.request(EMAIL);
    const token = h.mail.lastResetToken(EMAIL);
    await expect(h.passwordReset.reset(token, 'Alan-Secure-99!')).rejects.toMatchObject({
      response: { code: 'WEAK_PASSWORD' },
    });
    await expect(h.passwordReset.reset(token, NEW_PASSWORD)).resolves.toBeDefined();
  });
});
