import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AppConfigService } from '../../config/app-config.service.js';
import type { AuthUser } from '../../common/decorators/current-user.decorator.js';
import { RequestContext } from '../../common/context/request-context.js';
import { SessionService } from '../services/session.service.js';

interface AccessTokenClaims {
  sub: string;
  sid: string;
  email: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: AppConfigService,
    private readonly sessions: SessionService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_ACCESS_SECRET'),
      issuer: config.get('JWT_ISSUER'),
      audience: config.get('JWT_AUDIENCE'),
      algorithms: ['HS256'],
    });
  }

  /** Access tokens die with their session: logout / revoke / password reset take effect immediately. */
  async validate(claims: AccessTokenClaims): Promise<AuthUser> {
    if (!claims?.sub || !claims.sid) throw new UnauthorizedException();
    const active = await this.sessions.isActive(claims.sid, claims.sub);
    if (!active) {
      throw new UnauthorizedException({ message: 'Session is no longer active', code: 'SESSION_REVOKED' });
    }
    RequestContext.patch({ userId: claims.sub, userEmail: claims.email, sessionId: claims.sid });
    return { id: claims.sub, email: claims.email, sessionId: claims.sid };
  }
}
