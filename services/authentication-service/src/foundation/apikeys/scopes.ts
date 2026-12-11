import { BadRequestException, createParamDecorator, ExecutionContext, ForbiddenException } from '@nestjs/common';
import type { Request } from 'express';
import type { ResolvedMembership } from '../../common/http/express-augment.js';
import { PERMISSION_CATALOG } from '../../common/rbac/rbac.js';
import type { PrismaService } from '../../prisma/prisma.service.js';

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

/** System permissions plus the organization's custom permissions, in catalog order. */
export async function permissionOptions(prisma: PrismaService, organizationId: string): Promise<ScopeOption[]> {
  const custom = await prisma.permission.findMany({ where: { organizationId }, orderBy: [{ module: 'asc' }, { key: 'asc' }] });
  return [
    ...PERMISSION_CATALOG.map((p) => ({ key: p.key, name: p.name, description: p.description, module: p.module, custom: false })),
    ...custom.map((p) => ({ key: p.key, name: p.name, description: p.description ?? null, module: p.module, custom: true })),
  ];
}

export function groupScopes(options: ScopeOption[]): ScopeGroup[] {
  const groups = new Map<string, ScopeOption[]>();
  for (const o of options) groups.set(o.module, [...(groups.get(o.module) ?? []), o]);
  return [...groups.entries()].map(([module, scopes]) => ({ module, scopes }));
}

/** Scopes the caller may put on a key: permissions that exist AND that the caller holds. */
export async function grantableScopes(prisma: PrismaService, membership: ResolvedMembership): Promise<ScopeGroup[]> {
  const options = await permissionOptions(prisma, membership.organizationId);
  return groupScopes(options.filter((o) => membership.permissions.has(o.key)));
}

/**
 * Rejects unknown scopes (400 SCOPE_UNKNOWN) and scopes the caller does not hold itself
 * (403 SCOPE_NOT_GRANTABLE): a key can never be more powerful than the person who made it.
 */
export async function assertGrantable(prisma: PrismaService, membership: ResolvedMembership, scopes: string[]): Promise<void> {
  if (scopes.length === 0) return;
  const known = new Set((await permissionOptions(prisma, membership.organizationId)).map((o) => o.key));
  const unknown = scopes.filter((s) => !known.has(s));
  if (unknown.length) {
    throw new BadRequestException({ message: `Unknown scope: ${unknown.join(', ')}`, code: 'SCOPE_UNKNOWN', details: { field: 'scopes', scopes: unknown } });
  }
  const missing = scopes.filter((s) => !membership.permissions.has(s));
  if (missing.length) {
    throw new ForbiddenException({
      message: `You can't grant permissions you don't have: ${missing.join(', ')}`,
      code: 'SCOPE_NOT_GRANTABLE',
      details: { field: 'scopes', scopes: missing },
    });
  }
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
