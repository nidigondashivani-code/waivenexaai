import { BadRequestException, createParamDecorator, ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import type { ResolvedMembership } from '#common/controllers/http/express-augment.js';

/**
 * The caller's resolved membership (role + effective permissions). Set by PermissionsGuard, so only
 * use it on routes decorated with @Permissions().
 */
export const CurrentMembership = createParamDecorator((_data: unknown, ctx: ExecutionContext): ResolvedMembership => {
  const req = ctx.switchToHttp().getRequest<Request>();
  if (!req.membership) throw new ForbiddenException({ message: 'Organization membership required', code: 'NOT_A_MEMBER' });
  return req.membership;
});

export interface ScopeOption {
  key: string;
  name: string;
  description: string | null;
  module: string;
  custom: boolean;
}

export interface ScopeGroup {
  module: string;
  scopes: ScopeOption[];
}

export function groupScopes(options: ScopeOption[]): ScopeGroup[] {
  const groups = new Map<string, ScopeOption[]>();
  for (const o of options) groups.set(o.module, [...(groups.get(o.module) ?? []), o]);
  return [...groups.entries()].map(([module, scopes]) => ({ module, scopes }));
}

/** Parses an optional ISO expiry; must be in the future. `null` clears, `undefined` leaves unchanged. */
export function parseExpiry(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    throw new BadRequestException({ message: 'The expiry date must be in the future', code: 'EXPIRY_IN_PAST', details: { field: 'expiresAt' } });
  }
  return date;
}
