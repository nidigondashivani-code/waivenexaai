import type { AppConfigService } from '#app/config/app-config.service.js';
import type { JwtPayload } from '#app/interfaces/auth/auth.types.js';
import type { JwtService } from './jwt.service.js';

/** Issues and checks the short-lived access tokens (HS256, bound to one session). */
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS');
  }

  signAccessToken(payload: JwtPayload): { accessToken: string; expiresIn: number } {
    const accessToken = this.jwt.sign({ sid: payload.sid, email: payload.email }, this.config.get('JWT_ACCESS_SECRET'), {
      subject: payload.sub,
      expiresIn: this.accessTtlSeconds,
      issuer: this.config.get('JWT_ISSUER'),
      audience: this.config.get('JWT_AUDIENCE'),
      algorithm: 'HS256',
    });
    return { accessToken, expiresIn: this.accessTtlSeconds };
  }

  /** The token's claims, or null unless it is a valid, unexpired access token of this API. */
  verifyAccessToken(token: string): JwtPayload | null {
    const claims = this.jwt.verify(token, this.config.get('JWT_ACCESS_SECRET'), {
      issuer: this.config.get('JWT_ISSUER'),
      audience: this.config.get('JWT_AUDIENCE'),
      algorithms: ['HS256'],
    });
    if (!claims?.sub || typeof claims.sid !== 'string' || !claims.sid) return null;
    return { sub: claims.sub, sid: claims.sid, email: String(claims.email ?? '') };
  }
}
