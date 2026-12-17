import { Injectable } from '@nestjs/common';
import { OAuthProvider } from '#prisma/generated/prisma/enums.js';
import type { User } from '#prisma/generated/prisma/client.js';
import type { RequestMeta } from '#common/controllers/http/request-meta.js';
import { AuthService } from './auth.service.js';
import type { IssuedAuth } from '../models/interfaces/auth.types.js';
import type { MfaChallenge } from './mfa.service.js';
import type { OAuthProfile } from '../models/interfaces/oauth.types.js';
import { UserAccountRepository } from '../models/repositories/user-account.repository.js';
import { OAuthAccountRepository } from '../models/repositories/oauth-account.repository.js';
import { OAuthLoginError } from './exceptions/oauth-login.error.js';

const PROVIDER_ENUM = {
  google: OAuthProvider.GOOGLE,
  microsoft: OAuthProvider.MICROSOFT,
  github: OAuthProvider.GITHUB,
} as const;

@Injectable()
export class OAuthService {
  constructor(
    private readonly users: UserAccountRepository,
    private readonly accounts: OAuthAccountRepository,
    private readonly auth: AuthService,
  ) {}

  /** Upserts the user + OAuthAccount link and starts a session. */
  async login(profile: OAuthProfile, meta: RequestMeta): Promise<IssuedAuth | MfaChallenge> {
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
      if (!profile.emailVerified) throw new OAuthLoginError('OAUTH_EMAIL_UNVERIFIED');

      const existing = await this.users.findByEmail(profile.email);
      if (!existing) {
        user = await this.users.create({
          email: profile.email,
          name: profile.name,
          avatarUrl: profile.avatarUrl,
          emailVerifiedAt: new Date(),
        });
      } else if (!existing.emailVerifiedAt) {
        // Someone registered this address but never proved ownership. The provider just did,
        // so the unproven password is discarded to prevent pre-registration account takeover.
        user = await this.users.update(existing.id, {
          emailVerifiedAt: new Date(),
          passwordHash: null,
          avatarUrl: existing.avatarUrl ?? profile.avatarUrl,
        });
      } else {
        user = existing;
      }
      await this.accounts.link({ userId: user.id, provider, providerAccountId: profile.providerAccountId, email: profile.email });
    }
    // Accounts with 2FA still need their second factor after the provider vouches for them.
    if (user.mfaEnabledAt) return this.auth.challenge(user, true, provider);
    // OAuth sign-ins are persistent ("remember me") sessions.
    return this.auth.startSession(user, meta, true, provider);
  }
}
