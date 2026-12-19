import { Logger } from '#app/logs/logger.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { getRequestMeta } from '#app/utils/request-meta.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import { RefreshCookieService } from '#app/services/auth/refresh-cookie.service.js';
import { OAuthLoginError } from '#app/services/auth/exceptions/oauth-login.error.js';
import { OAuthService } from '#app/services/auth/oauth.service.js';
import type { OAuthProfile } from '#app/interfaces/auth/oauth.types.js';

export class OAuthController {
  private readonly logger = new Logger(OAuthController.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly oauth: OAuthService,
    private readonly cookie: RefreshCookieService,
  ) {}

  /** OAuth providers enabled on this deployment (render only these buttons) */
  providers = async (_req: Request, res: Response): Promise<void> => {
    return reply(res, 200, { providers: this.config.enabledOAuthProviders() });
  };

  /** Provider callback: sets the refresh cookie and 302s to FRONTEND_URL/auth/callback */
  callback = async (req: Request, res: Response): Promise<void> => {
    const provider = String(req.params.provider).toLowerCase();
    const target = new URL(`${this.config.frontendUrl}/auth/callback`);
    target.searchParams.set('provider', provider);

    const profile = req.user as OAuthProfile | null | undefined;
    if (!profile) {
      this.logger.warn(`OAuth ${provider} callback rejected`);
      target.searchParams.set('status', 'error');
      target.searchParams.set('error', 'OAUTH_FAILED');
      return res.redirect(302, target.toString());
    }

    try {
      const issued = await this.oauth.login(profile, getRequestMeta(req));
      if ('verificationEmail' in issued) {
        const verify = new URL(this.config.frontendUrl + '/verify-email');
        verify.searchParams.set('email', issued.verificationEmail);
        verify.searchParams.set('provider', provider);
        return res.redirect(302, verify.toString());
      }
      if ('mfaRequired' in issued) {
        // Second factor pending: the login page completes it. The token is single-use, short-lived and
        // worthless without the person's authenticator code.
        const login = new URL(`${this.config.frontendUrl}/login`);
        login.searchParams.set('mfa', issued.mfaToken);
        login.searchParams.set('provider', provider);
        return res.redirect(302, login.toString());
      }
      this.cookie.set(res, issued.refreshToken, issued.rememberMe, issued.refreshExpiresAt);
      target.searchParams.set('status', 'success');
    } catch (err) {
      const code = err instanceof OAuthLoginError ? err.code : 'OAUTH_FAILED';
      if (!(err instanceof OAuthLoginError)) this.logger.error(`OAuth ${provider} login failed: ${(err as Error).name}`);
      target.searchParams.set('status', 'error');
      target.searchParams.set('error', code);
    }
    res.redirect(302, target.toString());
  };
}
