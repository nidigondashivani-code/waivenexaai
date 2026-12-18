import { Controller, Get, Logger, Param, Query, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import type { Request, Response } from 'express';
import { Public } from '#common/controllers/decorators/public.decorator.js';
import { AuthThrottle } from '#common/controllers/decorators/auth-throttle.decorator.js';
import { getRequestMeta } from '#common/controllers/http/request-meta.js';
import { AppConfigService } from '#config/app-config.service.js';
import { RefreshCookieService } from '#modules/auth/services/refresh-cookie.service.js';
import { SsoLoginError } from '../services/exceptions/sso-login.error.js';
import { SsoLoginService } from '../services/sso-login.service.js';

const STATE_COOKIE = 'wn_sso_state';

/**
 * Browser-facing OIDC single sign-on: `/sso/<org-slug>/start` sends the person to the organization's
 * identity provider; `/sso/callback` (the redirect URI to register there) signs them in and 302s to
 * the frontend exactly like social sign-in (`/auth/callback?status=…&provider=sso`, or `/login?mfa=` for 2FA).
 */
@ApiTags('sso')
@Public()
@AuthThrottle()
@Controller('sso')
export class SsoLoginController {
  private readonly logger = new Logger(SsoLoginController.name);

  constructor(
    private readonly sso: SsoLoginService,
    private readonly config: AppConfigService,
    private readonly cookie: RefreshCookieService,
  ) {}

  private failure(res: Response, code: string): void {
    const target = new URL(`${this.config.frontendUrl}/auth/callback`);
    target.searchParams.set('provider', 'sso');
    target.searchParams.set('status', 'error');
    target.searchParams.set('error', code);
    res.redirect(302, target.toString());
  }

  @Get(':slug/start')
  @ApiParam({ name: 'slug', description: 'Organization slug' })
  @ApiOperation({ summary: "Start SSO: 302 to the organization's identity provider (navigate the browser here)" })
  @ApiResponse({ status: 302 })
  async start(@Param('slug') slug: string, @Res() res: Response): Promise<void> {
    try {
      const { url, state } = await this.sso.start(slug);
      res.cookie(STATE_COOKIE, state, {
        httpOnly: true,
        secure: this.config.isProduction,
        sameSite: 'lax', // must survive the top-level redirect back from the provider
        path: this.sso.cookiePath,
        maxAge: 10 * 60 * 1000,
      });
      res.redirect(302, url);
    } catch (err) {
      if (!(err instanceof SsoLoginError)) this.logger.error('SSO start failed', (err as Error).stack);
      this.failure(res, err instanceof SsoLoginError ? err.code : 'SSO_FAILED');
    }
  }

  @Get('callback')
  @ApiOperation({ summary: 'Identity provider redirect URI: signs the person in and 302s to the frontend' })
  @ApiResponse({ status: 302 })
  async callback(
    @Req() req: Request,
    @Res() res: Response,
    @Query('code') code?: string,
    @Query('state') state?: string,
    @Query('error') providerError?: string,
  ): Promise<void> {
    const expected = (req.cookies as Record<string, unknown> | undefined)?.[STATE_COOKIE];
    res.clearCookie(STATE_COOKIE, { path: this.sso.cookiePath });
    if (providerError) return this.failure(res, 'SSO_DENIED');
    const stateOk =
      typeof state === 'string' &&
      typeof expected === 'string' &&
      state.length === expected.length &&
      timingSafeEqual(Buffer.from(state), Buffer.from(expected));
    if (!stateOk || typeof code !== 'string' || !code) return this.failure(res, 'SSO_STATE_INVALID');

    try {
      const issued = await this.sso.complete(state, code, getRequestMeta(req));
      if ('mfaRequired' in issued) {
        const login = new URL(`${this.config.frontendUrl}/login`);
        login.searchParams.set('mfa', issued.mfaToken);
        login.searchParams.set('provider', 'sso');
        return res.redirect(302, login.toString());
      }
      this.cookie.set(res, issued.refreshToken, issued.rememberMe, issued.refreshExpiresAt);
      const target = new URL(`${this.config.frontendUrl}/auth/callback`);
      target.searchParams.set('provider', 'sso');
      target.searchParams.set('status', 'success');
      res.redirect(302, target.toString());
    } catch (err) {
      if (!(err instanceof SsoLoginError)) this.logger.error('SSO callback failed', (err as Error).stack);
      this.failure(res, err instanceof SsoLoginError ? err.code : 'SSO_FAILED');
    }
  }
}
