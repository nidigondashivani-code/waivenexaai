import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

export const OAUTH_STATE_COOKIE = 'wn_oauth_state';
export const OAUTH_STATE_PATH = '/api/v1/auth/oauth';

type StoreCb = (err: Error | null, state?: string) => void;
type VerifyCb = (err: Error | null, ok: boolean, info?: unknown) => void;

/**
 * Stateless CSRF protection for the OAuth dance (no express-session needed):
 * a random `state` is set in a short-lived httpOnly cookie and compared on callback.
 * Implements passport-oauth2's state-store interface (3-arg store / 3-arg verify).
 */
export class CookieStateStore {
  constructor(private readonly secure: boolean) {}

  store(req: Request, _meta: unknown, cb: StoreCb): void {
    const state = randomBytes(24).toString('base64url');
    req.res?.cookie(OAUTH_STATE_COOKIE, state, {
      httpOnly: true,
      secure: this.secure,
      sameSite: 'lax', // must survive the top-level redirect back from the provider
      path: OAUTH_STATE_PATH,
      maxAge: 10 * 60 * 1000,
    });
    cb(null, state);
  }

  verify(req: Request, providedState: string, cb: VerifyCb): void {
    const cookies = (req.cookies ?? {}) as Record<string, unknown>;
    const expected = cookies[OAUTH_STATE_COOKIE];
    req.res?.clearCookie(OAUTH_STATE_COOKIE, { path: OAUTH_STATE_PATH });
    const ok =
      typeof expected === 'string' &&
      typeof providedState === 'string' &&
      expected.length === providedState.length &&
      timingSafeEqual(Buffer.from(expected), Buffer.from(providedState));
    cb(null, ok, ok ? undefined : { message: 'Invalid OAuth state' });
  }
}
