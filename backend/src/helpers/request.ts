import type { Request } from 'express';
import type { Role } from '#app/constants/rbac.js';
import type { AuthUser } from '#app/types/auth-user.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';
import { ForbiddenException, UnauthorizedException } from '#app/utils/http-exceptions.js';

/** Typed access to what the middleware put on the request. Controllers read requests through these. */

export function pathParam(req: Request, name: string): string {
  const value = req.params[name];
  return Array.isArray(value) ? value.join('/') : (value ?? '');
}

/** One raw query value, as text (undefined when absent). */
export function queryValue(req: Request, name: string): string | undefined {
  const value = req.query[name];
  return value === undefined ? undefined : String(value);
}

/** The body, after `validateBody(Dto)`. */
export const validatedBody = <T>(req: Request): T => req.body as T;

/** The query, after `validateQuery(Dto)` (Express 5 makes `req.query` read-only, so it lives beside it). */
export const validatedQuery = <T>(req: Request): T => req.validatedQuery as T;

/** The signed-in person. API keys that belong to an organization have none. */
export function currentUser(req: Request): AuthUser {
  const user = req.user as AuthUser | undefined;
  if (user) return user;
  if (req.apiKey) {
    throw new ForbiddenException({
      message: 'This endpoint acts on behalf of a user. Use a personal access token or a user session.',
      code: 'USER_CONTEXT_REQUIRED',
    });
  }
  throw new UnauthorizedException();
}

/** The caller's standing in the organization, resolved by `requirePermissions` / `requireRoles`. */
export function currentMembership(req: Request): ResolvedMembership {
  if (!req.membership) throw new ForbiddenException({ message: 'Organization membership required', code: 'NOT_A_MEMBER' });
  return req.membership;
}

/** Who is changing roles / permissions: used by the privilege-escalation and hierarchy rules. */
export interface Actor {
  userId: string | null;
  role: Role;
  permissions: ReadonlySet<string>;
  principal: 'user' | 'api_key';
}

export function currentActor(req: Request): Actor {
  const { userId, role, permissions, principal } = currentMembership(req);
  return { userId, role, permissions, principal };
}
