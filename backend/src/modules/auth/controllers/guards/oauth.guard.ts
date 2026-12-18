import { identity } from '../../services/providers/oidc.js';
import { CanActivate, ExecutionContext, Injectable, NotFoundException } from '@nestjs/common';
import { AuthGuard, type IAuthGuard } from '@nestjs/passport';
import type { Request } from 'express';
import { AppConfigService, type OAuthProviderName } from '#config/app-config.service.js';
import { OAUTH_PROVIDERS } from '#modules/auth/models/interfaces/oauth.types.js';

/** Request key under which a failed OAuth attempt stores its reason. */
export const OAUTH_ERROR_KEY = 'oauthError';

function createProviderGuard(provider: OAuthProviderName): IAuthGuard {
  class ProviderGuard extends AuthGuard(provider) {
    override getAuthenticateOptions() {
      return { session: false };
    }
    // Never throw on failure: the callback handler redirects to the frontend with an error instead.
    override handleRequest<TUser>(err: unknown, user: TUser | false, info: unknown, ctx: ExecutionContext): TUser {
      if (err || !user) {
        const req = ctx.switchToHttp().getRequest<Request>();
        const reason =
          (err as Error | undefined)?.message ?? (info as { message?: string } | undefined)?.message ?? 'access_denied';
        (req as unknown as Record<string, unknown>)[OAUTH_ERROR_KEY] = reason;
        return null as TUser;
      }
      return user;
    }
  }
  return new ProviderGuard();
}

/** Resolves `:provider`, 404s when unknown or not configured, then delegates to passport. */
@Injectable()
export class OAuthGuard implements CanActivate {
  private readonly guards = new Map<OAuthProviderName, IAuthGuard>();

  constructor(private readonly config: AppConfigService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request>();
    const provider = String(req.params.provider ?? '').toLowerCase() as OAuthProviderName;
    if (!OAUTH_PROVIDERS.includes(provider) || !this.config.enabledOAuthProviders().includes(provider)) {
      throw new NotFoundException({
        message: `OAuth provider "${provider}" is not enabled`,
        code: 'OAUTH_PROVIDER_DISABLED',
      });
    }
    if (provider !== 'github') {
      const flow = identity(this.config, provider, req);
      if (!req.path.endsWith('/callback') && !req.path.endsWith('/callback/')) {
        flow.start();
        return true;
      }
      try { req.user = await flow.finish(); }
      catch { req.user = undefined; }
      return true;
    }
    let guard = this.guards.get(provider);
    if (!guard) {
      guard = createProviderGuard(provider);
      this.guards.set(provider, guard);
    }
    return (await guard.canActivate(context)) as boolean;
  }
}
