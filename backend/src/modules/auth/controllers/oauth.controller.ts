import { Controller, Get, Logger, Req, Res, UseGuards } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '#common/controllers/decorators/public.decorator.js';
import { AuthThrottle } from '#common/controllers/decorators/auth-throttle.decorator.js';
import { getRequestMeta } from '#common/controllers/http/request-meta.js';
import { AppConfigService } from '#config/app-config.service.js';
import { RefreshCookieService } from '../services/refresh-cookie.service.js';
import { OAuthProvidersResponseDto } from '../models/dto/auth-responses.dto.js';
import { OAuthGuard } from './guards/oauth.guard.js';
import { OAuthLoginError } from '../services/exceptions/oauth-login.error.js';
import { OAuthService } from '../services/oauth.service.js';
import type { OAuthProfile } from '../models/interfaces/oauth.types.js';

@ApiTags('oauth')
@Public()
@Controller('auth/oauth')
export class OAuthController {
  private readonly logger = new Logger(OAuthController.name);

  constructor(
    private readonly config: AppConfigService,
    private readonly oauth: OAuthService,
    private readonly cookie: RefreshCookieService,
  ) {}

  @Get('providers')
  @ApiOperation({ summary: 'OAuth providers enabled on this deployment (render only these buttons)' })
  @ApiOkResponse({ type: OAuthProvidersResponseDto })
  providers() {
    return { providers: this.config.enabledOAuthProviders() };
  }

  @Get(':provider')
  @AuthThrottle()
  @UseGuards(OAuthGuard)
  @ApiParam({ name: 'provider', enum: ['google', 'microsoft', 'github'] })
  @ApiOperation({ summary: 'Start OAuth: 302 redirect to the provider (navigate the browser here)' })
  @ApiResponse({ status: 302, description: 'Redirect to provider consent screen' })
  @ApiResponse({ status: 404, description: 'OAUTH_PROVIDER_DISABLED' })
  start(): void {
    // The provider guard performs the redirect inside OAuthGuard.
  }

  @Get(':provider/callback')
  @UseGuards(OAuthGuard)
  @ApiParam({ name: 'provider', enum: ['google', 'microsoft', 'github'] })
  @ApiOperation({
    summary: 'Provider callback: sets the refresh cookie and 302s to FRONTEND_URL/auth/callback',
    description:
      'Success: `/auth/callback?status=success&provider=google` → frontend calls POST /auth/refresh to obtain the access token. ' +
      'Failure: `/auth/callback?status=error&provider=google&error=<CODE>`. No tokens are ever placed in the URL.',
  })
  @ApiResponse({ status: 302 })
  async callback(@Req() req: Request, @Res() res: Response): Promise<void> {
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
  }
}
