import { beforeEach, describe, expect, it } from '@jest/globals';
import { createAuthHarness, META, STRONG_PASSWORD } from '../../../support/auth-harness.js';
import { OAuthAccountRepository } from '#app/repositories/auth/oauth-account.repository.js';
import { UserAccountRepository } from '#app/repositories/auth/user-account.repository.js';
import type { OAuthProfile } from '#app/interfaces/auth/oauth.types.js';
import { OAuthService } from '#app/services/auth/oauth.service.js';

const EMAIL = 'asha@example.com';
const google = (extra: Partial<OAuthProfile> = {}): OAuthProfile => ({
  provider: 'google', providerAccountId: 'g-1', email: EMAIL, emailVerified: true, name: 'Asha Rao', avatarUrl: null, ...extra,
});
const microsoft = (extra: Partial<OAuthProfile> = {}): OAuthProfile => ({
  provider: 'microsoft', providerAccountId: 'm-1', email: EMAIL, emailVerified: false, name: 'Asha Rao', avatarUrl: null, ...extra,
});

describe('OAuthService', () => {
  let h: ReturnType<typeof createAuthHarness>;
  let oauth: OAuthService;
  beforeEach(() => {
    h = createAuthHarness();
    oauth = new OAuthService(new UserAccountRepository(h.prisma), new OAuthAccountRepository(h.prisma), h.auth);
  });

  it('signs a new Google user in with a verified email and no organization or role', async () => {
    const result = await oauth.login(google(), META);
    expect('body' in result && result.body.user).toMatchObject({ email: EMAIL, emailVerified: true });
    expect(h.db.tables.user[0].appRole ?? null).toBeNull();
    expect(h.db.tables.oAuthAccount).toHaveLength(1);
  });

  it('refuses a Google account whose email Google has not verified', async () => {
    await expect(oauth.login(google({ emailVerified: false }), META)).rejects.toMatchObject({ code: 'OAUTH_EMAIL_UNVERIFIED' });
  });

  it('makes a new Microsoft user prove the address with an email code before any session', async () => {
    const result = await oauth.login(microsoft(), META);
    expect(result).toEqual({ verificationEmail: EMAIL });
    expect(h.db.tables.user[0]).toMatchObject({ email: EMAIL, emailVerifiedAt: null });
    expect(h.mail.lastOtp(EMAIL)).toMatch(/^\d{4}$/);
    expect(h.db.tables.session ?? []).toHaveLength(0);
  });

  it('never links a provider to an existing account just because the email matches', async () => {
    await h.auth.register({ name: 'Asha Rao', email: EMAIL, password: STRONG_PASSWORD });
    await h.auth.verifyEmail(EMAIL, h.mail.lastOtp(EMAIL), META);
    await expect(oauth.login(google(), META)).rejects.toMatchObject({ code: 'OAUTH_LINK_REQUIRED' });
    await expect(oauth.login(microsoft(), META)).rejects.toMatchObject({ code: 'OAUTH_LINK_REQUIRED' });
    expect(h.db.tables.oAuthAccount ?? []).toHaveLength(0);
  });

  it('replaces an abandoned, unverified password sign-up (its password no longer works)', async () => {
    await h.auth.register({ name: 'Someone Else', email: EMAIL, password: STRONG_PASSWORD });
    await oauth.login(google(), META);
    expect(h.db.tables.user).toHaveLength(1);
    expect(h.db.tables.user[0]).toMatchObject({ name: 'Asha Rao', passwordHash: null });
  });
});
