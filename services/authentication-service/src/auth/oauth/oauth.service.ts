import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { OAuthProvider } from '../../generated/prisma/enums.js';
import type { User } from '../../generated/prisma/client.js';
import type { RequestMeta } from '../../common/http/request-meta.js';
import { AuthService } from '../auth.service.js';
import type { IssuedAuth } from '../auth.types.js';
import type { MfaChallenge } from '../mfa/mfa.service.js';
import type { OAuthProfile } from './oauth.types.js';

export class OAuthLoginError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

const PROVIDER_ENUM = {
  google: OAuthProvider.GOOGLE,
  microsoft: OAuthProvider.MICROSOFT,
  github: OAuthProvider.GITHUB,
} as const;

@Injectable()
export class OAuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
  ) {}

  /** Upserts the user + OAuthAccount link and starts a session. */
  async login(profile: OAuthProfile, meta: RequestMeta): Promise<IssuedAuth | MfaChallenge> {
    const provider = PROVIDER_ENUM[profile.provider];
    const linked = await this.prisma.oAuthAccount.findUnique({
      where: { provider_providerAccountId: { provider, providerAccountId: profile.providerAccountId } },
      include: { user: true },
    });

    let user: User;
    if (linked) {
      user = linked.user;
      if (!user.avatarUrl && profile.avatarUrl) {
        user = await this.prisma.user.update({ where: { id: user.id }, data: { avatarUrl: profile.avatarUrl } });
      }
    } else {
      if (!profile.email) throw new OAuthLoginError('OAUTH_EMAIL_REQUIRED');
      if (!profile.emailVerified) throw new OAuthLoginError('OAUTH_EMAIL_UNVERIFIED');

      const existing = await this.prisma.user.findUnique({ where: { email: profile.email } });
      if (!existing) {
        user = await this.prisma.user.create({
          data: {
            email: profile.email,
            name: profile.name,
            avatarUrl: profile.avatarUrl,
            emailVerifiedAt: new Date(),
          },
        });
      } else if (!existing.emailVerifiedAt) {
        // Someone registered this address but never proved ownership. The provider just did,
        // so the unproven password is discarded to prevent pre-registration account takeover.
        user = await this.prisma.user.update({
          where: { id: existing.id },
          data: { emailVerifiedAt: new Date(), passwordHash: null, avatarUrl: existing.avatarUrl ?? profile.avatarUrl },
        });
      } else {
        user = existing;
      }
      await this.prisma.oAuthAccount.create({
        data: { userId: user.id, provider, providerAccountId: profile.providerAccountId, email: profile.email },
      });
    }
    // Accounts with 2FA still need their second factor after the provider vouches for them.
    if (user.mfaEnabledAt) return this.auth.challenge(user, true, provider);
    // OAuth sign-ins are persistent ("remember me") sessions.
    return this.auth.startSession(user, meta, true, provider);
  }
}
