import { HttpException } from '#app/utils/http-exceptions.js';
import { OAuthProvider } from '#app/prisma/generated/prisma/enums.js';
import type { User } from '#app/prisma/generated/prisma/client.js';
import type { RequestMeta } from '#app/utils/request-meta.js';
import { AuthService } from './auth.service.js';
import type { IssuedAuth } from '#app/interfaces/auth/auth.types.js';
import type { MfaChallenge } from './mfa.service.js';
import type { OAuthProfile } from '#app/interfaces/auth/oauth.types.js';
import { UserAccountRepository } from '#app/repositories/auth/user-account.repository.js';
import { OAuthAccountRepository } from '#app/repositories/auth/oauth-account.repository.js';
import { OAuthLoginError } from '#app/services/auth/exceptions/oauth-login.error.js';

const PROVIDER_ENUM = {
  google: OAuthProvider.GOOGLE,
  microsoft: OAuthProvider.MICROSOFT,
  github: OAuthProvider.GITHUB,
} as const;

export class OAuthService {
  constructor(
    private readonly users: UserAccountRepository,
    private readonly accounts: OAuthAccountRepository,
    private readonly auth: AuthService,
  ) {}

  /** Upserts the user + OAuthAccount link and starts a session. */
  async login(profile: OAuthProfile, meta: RequestMeta): Promise<IssuedAuth | MfaChallenge | {verificationEmail: string}> {
    const provider = PROVIDER_ENUM[profile.provider];
    const linked = await this.accounts.findLinkedWithUser(provider, profile.providerAccountId);

    let user: User;
    if (linked) {
      user = linked.user;
      if (!user.avatarUrl && profile.avatarUrl) {
        user = await this.users.update(user.id, { avatarUrl: profile.avatarUrl });
      }
    } else {
      if (!profile.email) throw new OAuthLoginError('OAUTH_EMAIL_REQUIRED');
      if (!profile.emailVerified && profile.provider !== 'microsoft') throw new OAuthLoginError('OAUTH_EMAIL_UNVERIFIED');
      // Never link to an existing account just because the email matches: the owner signs in first and
      // connects the provider from Security settings. An abandoned, unproven sign-up is replaced instead.
      const existing = await this.users.findByEmail(profile.email);
      if (existing && !(await this.users.discardPendingSignup(existing.id))) throw new OAuthLoginError('OAUTH_LINK_REQUIRED');
      user = await this.accounts.createLinked({
        provider, providerAccountId:profile.providerAccountId,email:profile.email,name:profile.name,
        avatarUrl:profile.avatarUrl,verified:profile.emailVerified,
      });
    }
    // The provider did not vouch for the address (Microsoft never does): prove it with an email code first.
    if (!user.emailVerifiedAt) {
      try {
        await this.auth.resendOtp(user.email);
      } catch (err) {
        // A code sent under a minute ago is still valid; anything else (mail down) is a real failure.
        if (!(err instanceof HttpException && err.getStatus() === 429)) throw err;
      }
      return { verificationEmail: user.email };
    }
    // Accounts with 2FA still need their second factor after the provider vouches for them.
    if (user.mfaEnabledAt) return this.auth.challenge(user, true, provider);
    // OAuth sign-ins are persistent ("remember me") sessions.
    return this.auth.startSession(user, meta, true, provider);
  }
}
