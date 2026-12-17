import { Injectable } from '@nestjs/common';
import type { CookieOptions, Request, Response } from 'express';
import { AppConfigService } from '../../config/app-config.service.js';

export const API_PREFIX = 'api/v1';
/** The refresh cookie is only ever sent to this path. */
export const REFRESH_COOKIE_PATH = `/${API_PREFIX}/auth/refresh`;

@Injectable()
export class RefreshCookieService {
  constructor(private readonly config: AppConfigService) {}

  get name(): string {
    return this.config.get('REFRESH_COOKIE_NAME');
  }

  private baseOptions(): CookieOptions {
    const sameSite = this.config.get('COOKIE_SAMESITE');
    return {
      httpOnly: true,
      // SameSite=None is only accepted by browsers together with Secure.
      secure: this.config.get('COOKIE_SECURE') || sameSite === 'none',
      sameSite,
      path: REFRESH_COOKIE_PATH,
      domain: this.config.get('COOKIE_DOMAIN') || undefined,
    };
  }

  /** rememberMe → persistent cookie until `expiresAt`; otherwise a browser-session cookie. */
  set(res: Response, token: string, rememberMe: boolean, expiresAt: Date): void {
    res.cookie(this.name, token, {
      ...this.baseOptions(),
      ...(rememberMe ? { expires: expiresAt } : {}),
    });
  }

  clear(res: Response): void {
    res.clearCookie(this.name, this.baseOptions());
  }

  read(req: Request): string | null {
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const value = cookies[this.name];
    return typeof value === 'string' && value.length > 0 ? value : null;
  }
}
