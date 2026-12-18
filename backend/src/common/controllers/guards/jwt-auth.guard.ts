import { ExecutionContext, HttpException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuthGuard } from '@nestjs/passport';
import type { Request, Response } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { ApiKeyAuthenticator, extractApiKey } from '#common/models/interfaces/api-key-authenticator.interface.js';

/**
 * Global guard: every route needs a credential unless marked @Public():
 *   - a session access token: `Authorization: Bearer <jwt>`
 *   - an API key / personal access token: `x-api-key: wnk_…` (or `Authorization: Bearer wnk_…`)
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  constructor(
    private readonly reflector: Reflector,
    private readonly apiKeys: ApiKeyAuthenticator,
  ) {
    super();
  }

  override async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;
    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const apiKey = extractApiKey(req);
    if (apiKey) {
      await this.apiKeys.authenticate(apiKey, req, http.getResponse<Response>());
      return true;
    }
    return (await super.canActivate(context)) as boolean;
  }

  override handleRequest<TUser>(err: unknown, user: TUser | false): TUser {
    if (err instanceof HttpException) throw err;
    if (err || !user) {
      throw new UnauthorizedException({
        message: 'Authentication required',
        code: 'UNAUTHENTICATED',
      });
    }
    return user;
  }
}
