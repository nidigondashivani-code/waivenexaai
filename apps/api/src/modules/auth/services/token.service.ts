import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { AppConfigService } from '#config/app-config.service.js';
import type { JwtPayload } from '../models/interfaces/auth.types.js';

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
  ) {}

  get accessTtlSeconds(): number {
    return this.config.get('JWT_ACCESS_TTL_SECONDS');
  }

  async signAccessToken(payload: JwtPayload): Promise<{ accessToken: string; expiresIn: number }> {
    const accessToken = await this.jwt.signAsync(
      { sid: payload.sid, email: payload.email },
      {
        subject: payload.sub,
        expiresIn: this.accessTtlSeconds,
        issuer: this.config.get('JWT_ISSUER'),
        audience: this.config.get('JWT_AUDIENCE'),
        secret: this.config.get('JWT_ACCESS_SECRET'),
        algorithm: 'HS256',
      },
    );
    return { accessToken, expiresIn: this.accessTtlSeconds };
  }
}
