import type { RequestHandler } from 'express';
import { type ApiKeyAuthenticator, extractApiKey } from '#app/interfaces/common/api-key-authenticator.interface.js';
import type { SessionService } from '#app/services/auth/session.service.js';
import type { TokenService } from '#app/services/auth/token.service.js';
import type { AuthUser } from '#app/types/auth-user.js';
import { UnauthorizedException } from '#app/utils/http-exceptions.js';
import { RequestContext } from '#app/utils/request-context.js';

/**
 * Requires a credential:
 *   - a session access token: `Authorization: Bearer <jwt>`
 *   - an API key / personal access token: `x-api-key: wnk_…` (or `Authorization: Bearer wnk_…`)
 * Access tokens die with their session: logout, revocation and password resets take effect immediately.
 */
export function createAuthenticate(apiKeys: ApiKeyAuthenticator, tokens: TokenService, sessions: SessionService): RequestHandler {
  return async (req, res, next) => {
    const apiKey = extractApiKey(req);
    if (apiKey) {
      await apiKeys.authenticate(apiKey, req, res);
      return next();
    }
    const bearer = req.headers.authorization?.match(/^bearer\s+(\S+)/i)?.[1];
    const claims = bearer ? tokens.verifyAccessToken(bearer) : null;
    if (!claims) throw new UnauthorizedException({ message: 'Authentication required', code: 'UNAUTHENTICATED' });
    if (!(await sessions.isActive(claims.sid, claims.sub))) {
      throw new UnauthorizedException({ message: 'Session is no longer active', code: 'SESSION_REVOKED' });
    }
    RequestContext.patch({ userId: claims.sub, userEmail: claims.email, sessionId: claims.sid });
    req.user = { id: claims.sub, email: claims.email, sessionId: claims.sid } satisfies AuthUser;
    next();
  };
}
