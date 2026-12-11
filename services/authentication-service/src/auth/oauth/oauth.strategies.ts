import { Logger } from '@nestjs/common';
import passport from 'passport';
import { Strategy as GoogleStrategy, type Profile as GoogleProfile } from 'passport-google-oauth20';
import { Strategy as GitHubStrategy } from 'passport-github2';
import { Strategy as MicrosoftStrategy } from 'passport-microsoft';
import type { AppConfigService, OAuthProviderName } from '../../config/app-config.service.js';
import { CookieStateStore } from './oauth-state.store.js';
import type { OAuthProfile } from './oauth.types.js';

type Done = (err: unknown, user?: OAuthProfile | false) => void;

export const OAUTH_SCOPES: Record<OAuthProviderName, string[]> = {
  google: ['openid', 'email', 'profile'],
  microsoft: ['openid', 'email', 'profile', 'User.Read'],
  github: ['read:user', 'user:email'],
};

interface RawEmail {
  value?: string;
  verified?: boolean;
  primary?: boolean;
}

function fromGoogle(p: GoogleProfile): OAuthProfile {
  const email = p.emails?.[0] as RawEmail | undefined;
  const verifiedFlag = (p as unknown as { _json?: { email_verified?: boolean } })._json?.email_verified;
  return {
    provider: 'google',
    providerAccountId: p.id,
    email: email?.value?.toLowerCase() ?? null,
    emailVerified: email?.verified === true || verifiedFlag === true,
    name: p.displayName || email?.value || 'Google user',
    avatarUrl: p.photos?.[0]?.value ?? null,
  };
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

function fromMicrosoft(p: { id: string; displayName?: string; emails?: RawEmail[]; _json?: { mail?: string; userPrincipalName?: string } }): OAuthProfile {
  const email = p.emails?.[0]?.value ?? p._json?.mail ?? null;
  return {
    provider: 'microsoft',
    providerAccountId: p.id,
    email: email?.toLowerCase() ?? null,
    // Microsoft Graph `mail` is a tenant-managed address; treated as verified.
    emailVerified: !!email,
    name: p.displayName || email || 'Microsoft user',
    avatarUrl: null,
  };
}

/**
 * Registers a passport strategy for every provider whose credentials are configured.
 * Missing credentials simply leave the provider disabled (routes answer 404).
 */
export function registerOAuthStrategies(config: AppConfigService): OAuthProviderName[] {
  const logger = new Logger('OAuth');
  const store = new CookieStateStore(config.get('COOKIE_SECURE'));
  const callback = (p: OAuthProviderName) => `${config.apiPublicUrl}/auth/oauth/${p}/callback`;
  const enabled: OAuthProviderName[] = [];

  const google = config.oauthCredentials('google');
  if (google) {
    passport.use(
      'google',
      new GoogleStrategy(
        { ...google, callbackURL: callback('google'), scope: OAUTH_SCOPES.google, store: store as never },
        (_at: string, _rt: string, profile: GoogleProfile, done: Done) => done(null, fromGoogle(profile)),
      ),
    );
    enabled.push('google');
  }

  const microsoft = config.oauthCredentials('microsoft');
  if (microsoft) {
    passport.use(
      'microsoft',
      new MicrosoftStrategy(
        {
          ...microsoft,
          callbackURL: callback('microsoft'),
          scope: OAUTH_SCOPES.microsoft,
          tenant: config.get('MICROSOFT_TENANT'),
          store,
        },
        (_at, _rt, profile, done) => done(null, fromMicrosoft(profile)),
      ) as unknown as passport.Strategy,
    );
    enabled.push('microsoft');
  }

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
    enabled.push('github');
  }

  logger.log(enabled.length ? `Enabled OAuth providers: ${enabled.join(', ')}` : 'No OAuth providers configured');
  return enabled;
}
