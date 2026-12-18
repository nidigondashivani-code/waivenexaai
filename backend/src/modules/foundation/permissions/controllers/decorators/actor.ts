import { createParamDecorator, ForbiddenException, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Role } from '#common/services/rbac/rbac.js';

/** Who is changing roles / permissions: used by the privilege-escalation and hierarchy guards. */
export interface Actor {
  userId: string | null;
  role: Role;
  permissions: ReadonlySet<string>;
  principal: 'user' | 'api_key';
}

/**
 * The caller's resolved membership (set by the PermissionsGuard, so only use on routes with
 * `@Permissions(...)`).
 */
export const CurrentActor = createParamDecorator((_data: unknown, ctx: ExecutionContext): Actor => {
  const m = ctx.switchToHttp().getRequest<Request>().membership;
  if (!m) throw new ForbiddenException({ message: 'Organization membership required', code: 'NOT_A_MEMBER' });
  return { userId: m.userId, role: m.role, permissions: m.permissions, principal: m.principal };
});
