import type { CookieOptions, Request, Response } from 'express';
import { AppConfigService } from '#app/config/app-config.service.js';
import { API_PREFIX } from '#app/constants/api.js';

export class RefreshCookieService {
  /** `prefix`: where the auth routes are mounted. The cookie is only ever sent to their refresh endpoint. */
  constructor(
    private readonly config: AppConfigService,
    private readonly prefix: string = API_PREFIX,
  ) {}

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
      path: `${this.prefix}/auth/refresh`,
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
