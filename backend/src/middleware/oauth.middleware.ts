import type { Request, RequestHandler } from 'express';
import passport from 'passport';
import type { AppConfigService, OAuthProviderName } from '#app/config/app-config.service.js';
import { OAUTH_PROVIDERS, type OAuthProfile } from '#app/interfaces/auth/oauth.types.js';
import { identity } from '#app/services/auth/providers/oidc.js';
import { NotFoundException } from '#app/utils/http-exceptions.js';

export interface OAuthSteps {
  /** Redirects the browser to the provider's consent screen. */
  start: RequestHandler;
  /** Exchanges the code for the profile (`req.user`). Leaves it unset when the sign-in failed. */
  finish: RequestHandler;
}

/**
 * Sign-in with `:provider`: OpenID Connect for Google and Microsoft, passport for GitHub. 404 when the
 * provider is unknown or not configured. A failed sign-in does not throw, because the callback
 * redirects the browser to the frontend with an error instead.
 */
export function createOAuth(config: AppConfigService): OAuthSteps {
  const enabledProvider = (req: Request): OAuthProviderName => {
    const provider = String(req.params.provider ?? '').toLowerCase() as OAuthProviderName;
    if (!OAUTH_PROVIDERS.includes(provider) || !config.enabledOAuthProviders().includes(provider)) {
      throw new NotFoundException({ message: `OAuth provider "${provider}" is not enabled`, code: 'OAUTH_PROVIDER_DISABLED' });
    }
    return provider;
  };
  const github: RequestHandler = (req, res, next) => {
    const done = (err: unknown, profile?: OAuthProfile | false | null) => {
      req.user = (!err && profile) || undefined;
      next();
    };
    (passport.authenticate('github', { session: false }, done as never) as RequestHandler)(req, res, next);
  };
  return {
    start: (req, res, next) => {
      const provider = enabledProvider(req);
      if (provider === 'github') return github(req, res, next);
      identity(config, provider, req).start();
    },
    finish: async (req, res, next) => {
      const provider = enabledProvider(req);
      if (provider === 'github') return github(req, res, next);
      req.user = await identity(config, provider, req).finish().catch(() => undefined);
      next();
    },
  };
}
