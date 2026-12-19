import { Logger } from '#app/logs/logger.js';
import passport from 'passport';

import { Strategy as GitHubStrategy } from 'passport-github2';

import type { AppConfigService, OAuthProviderName } from '#app/config/app-config.service.js';
import { CookieStateStore } from '#app/services/auth/providers/oauth-state.store.js';
import type { OAuthProfile } from '#app/interfaces/auth/oauth.types.js';

type Done = (err: unknown, user?: OAuthProfile | false) => void;

export const OAUTH_SCOPES: Record<OAuthProviderName, string[]> = {
  google: ['openid', 'email', 'profile'],
  microsoft: ['openid', 'email', 'profile'],
  github: ['read:user', 'user:email'],
};

interface RawEmail {
  value?: string;
  verified?: boolean;
  primary?: boolean;
}

function fromGitHub(p: { id: string; displayName?: string; username?: string; emails?: RawEmail[]; photos?: { value: string }[] }): OAuthProfile {
  const emails = p.emails ?? [];
  const best = emails.find((e) => e.primary && e.verified) ?? emails.find((e) => e.verified);
  return {
    provider: 'github',
    providerAccountId: String(p.id),
    email: best?.value?.toLowerCase() ?? null,
    emailVerified: !!best,
    name: p.displayName || p.username || 'GitHub user',
    avatarUrl: p.photos?.[0]?.value ?? null,
  };
}

export function registerOAuthStrategies(config: AppConfigService): OAuthProviderName[] {
  const logger = new Logger('OAuth');
  const store = new CookieStateStore(config.get('COOKIE_SECURE'));
  const callback = (p: OAuthProviderName) => `${config.apiPublicUrl}/auth/oauth/${p}/callback`;
  const enabled: OAuthProviderName[] = config.enabledOAuthProviders();
  const github = config.oauthCredentials('github');
  if (github) {
    passport.use(
      'github',
      new GitHubStrategy(
        {
          ...github,
          callbackURL: callback('github'),
          scope: OAUTH_SCOPES.github,
          allRawEmails: true,
          store: store as never,
        } as never,
        (_at: string, _rt: string, profile: Parameters<typeof fromGitHub>[0], done: Done) =>
          done(null, fromGitHub(profile)),
      ) as unknown as passport.Strategy,
    );

  }

  logger.log(enabled.length ? `Enabled OAuth providers: ${enabled.join(', ')}` : 'No OAuth providers configured');
  return enabled;
}
