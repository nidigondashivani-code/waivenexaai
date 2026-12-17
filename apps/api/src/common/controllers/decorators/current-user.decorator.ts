import { createParamDecorator, ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

/** Shape placed on `req.user` by the JWT strategy (and by personal access tokens). */
export interface AuthUser {
  id: string;
  email: string;
  /** Empty for personal access tokens. */
  sessionId: string;
}

export const CurrentUser = createParamDecorator(
  (field: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Request>();
    const user = req.user as AuthUser | undefined;
    if (!user) {
      if (req.apiKey) {
        throw new ForbiddenException({
          message: 'This endpoint acts on behalf of a user. Use a personal access token or a user session.',
          code: 'USER_CONTEXT_REQUIRED',
        });
      }
      throw new UnauthorizedException();
    }
    return field ? user[field] : user;
  },
);
