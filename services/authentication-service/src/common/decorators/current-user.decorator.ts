import { createParamDecorator, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';

/** Shape placed on `req.user` by the JWT strategy. */
export interface AuthUser {
  id: string;
  email: string;
  sessionId: string;
}

export const CurrentUser = createParamDecorator(
  (field: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const req = ctx.switchToHttp().getRequest<Request>();
    const user = req.user as AuthUser | undefined;
    if (!user) throw new UnauthorizedException();
    return field ? user[field] : user;
  },
);
