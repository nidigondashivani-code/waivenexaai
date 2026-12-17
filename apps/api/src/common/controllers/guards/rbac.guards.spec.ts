import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { Roles } from '../decorators/roles.decorator.js';
import { Permissions } from '../decorators/permissions.decorator.js';
import { RolesGuard } from './roles.guard.js';
import { PermissionsGuard } from './permissions.guard.js';
import { MembershipResolver } from './membership-resolver.service.js';
import { MembershipRepository } from '#common/models/repositories/membership.repository.js';
import type { PrismaService } from '#prisma/prisma.service.js';
import { computeEffectivePermissions, hasPermission, permissionsFor, roleSatisfies, type Role } from '#common/services/rbac/rbac.js';
import type { PermissionResolver } from '#common/services/rbac/permission-resolver.service.js';
import type { AccessPolicyService } from '#common/services/security/access-policy.service.js';

const ORG = '11111111-1111-4111-8111-111111111111';
const USER = { id: 'user-1', email: 'u@example.com', sessionId: 's-1' };

class TestController {
  @Roles('ADMIN') adminOnly() {}
  @Roles('MEMBER', 'OWNER') memberOrAbove() {}
  @Permissions('workspace:create') createWorkspace() {}
  @Permissions('org:read', 'billing:manage') billing() {}
  open() {}
}

function ctx(handler: keyof TestController, req: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => TestController.prototype[handler],
    getClass: () => TestController,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const orgReq = () => ({ user: USER, params: { organizationId: ORG }, headers: {} });

describe('RBAC guards', () => {
  let findUnique: jest.Mock<(args: unknown) => Promise<unknown>>;
  let roles: RolesGuard;
  let perms: PermissionsGuard;

  const memberAs = (role: Role | null, status = 'ACTIVE') =>
    findUnique.mockResolvedValue(role ? { id: 'm1', userId: USER.id, organizationId: ORG, role, status } : null);

  let assertPolicy: jest.Mock<(...args: unknown[]) => Promise<void>>;

  beforeEach(() => {
    findUnique = jest.fn<(args: unknown) => Promise<unknown>>();
    assertPolicy = jest.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(undefined);
    const prisma = { membership: { findUnique } } as unknown as PrismaService;
    const permissionResolver = {
      forMember: async (_org: string, _user: string, role: Role) => computeEffectivePermissions(role),
    } as unknown as PermissionResolver;
    const policy = { assert: assertPolicy } as unknown as AccessPolicyService;
    const resolver = new MembershipResolver(new MembershipRepository(prisma), permissionResolver, policy);
    const reflector = new Reflector();
    roles = new RolesGuard(reflector, resolver);
    perms = new PermissionsGuard(reflector, resolver);
  });

  describe('RolesGuard', () => {
    it('allows routes without @Roles without touching the DB', async () => {
      await expect(roles.canActivate(ctx('open', { user: USER, params: {}, headers: {} }))).resolves.toBe(true);
      expect(findUnique).not.toHaveBeenCalled();
    });

    it.each<[Role, boolean]>([
      ['OWNER', true],
      ['ADMIN', true],
      ['MANAGER', false],
      ['MEMBER', false],
      ['VIEWER', false],
    ])('@Roles(ADMIN) with %s -> %s', async (role, allowed) => {
      memberAs(role);
      const run = roles.canActivate(ctx('adminOnly', orgReq()));
      if (allowed) await expect(run).resolves.toBe(true);
      else await expect(run).rejects.toMatchObject({ status: 403, response: { code: 'INSUFFICIENT_ROLE' } });
    });

    it('uses the least privileged listed role as threshold', async () => {
      memberAs('MEMBER');
      await expect(roles.canActivate(ctx('memberOrAbove', orgReq()))).resolves.toBe(true);
    });

    it('resolves the organization from the x-organization-id header', async () => {
      memberAs('OWNER');
      const req: Record<string, unknown> = { user: USER, params: {}, headers: { 'x-organization-id': ORG } };
      await expect(roles.canActivate(ctx('adminOnly', req))).resolves.toBe(true);
      expect(findUnique).toHaveBeenCalledWith({
        where: { userId_organizationId: { userId: USER.id, organizationId: ORG } },
      });
      expect(req.membership).toMatchObject({ role: 'OWNER', organizationId: ORG });
    });

    it('400s without organization context, 403s for non-members', async () => {
      await expect(
        roles.canActivate(ctx('adminOnly', { user: USER, params: {}, headers: {} })),
      ).rejects.toMatchObject({ status: 400, response: { code: 'ORGANIZATION_REQUIRED' } });

      memberAs(null);
      await expect(roles.canActivate(ctx('adminOnly', orgReq()))).rejects.toMatchObject({
        status: 403,
        response: { code: 'NOT_A_MEMBER' },
      });
    });

    it('rejects malformed organization ids', async () => {
      await expect(
        roles.canActivate(ctx('adminOnly', { user: USER, params: { organizationId: 'nope' }, headers: {} })),
      ).rejects.toMatchObject({ status: 400, response: { code: 'ORGANIZATION_INVALID' } });
    });

    it('401s when no user is attached', async () => {
      await expect(
        roles.canActivate(ctx('adminOnly', { params: { organizationId: ORG }, headers: {} })),
      ).rejects.toMatchObject({ status: 401 });
    });
  });

  describe('PermissionsGuard', () => {
    it.each<[Role, boolean]>([
      ['OWNER', true],
      ['ADMIN', true],
      ['MANAGER', false],
      ['MEMBER', false],
      ['VIEWER', false],
    ])('workspace:create with %s -> %s', async (role, allowed) => {
      memberAs(role);
      const run = perms.canActivate(ctx('createWorkspace', orgReq()));
      if (allowed) await expect(run).resolves.toBe(true);
      else
        await expect(run).rejects.toMatchObject({ status: 403, response: { code: 'INSUFFICIENT_PERMISSIONS' } });
    });

    it('requires ALL listed permissions', async () => {
      memberAs('ADMIN');
      await expect(perms.canActivate(ctx('billing', orgReq()))).rejects.toMatchObject({
        response: { details: { missing: ['billing:manage'] } },
      });
      memberAs('OWNER');
      await expect(perms.canActivate(ctx('billing', orgReq()))).resolves.toBe(true);
    });

    it('reuses a membership already resolved on the request (one DB hit for both guards)', async () => {
      memberAs('ADMIN');
      const req = orgReq();
      await roles.canActivate(ctx('adminOnly', req));
      await perms.canActivate(ctx('createWorkspace', req));
      expect(findUnique).toHaveBeenCalledTimes(1);
    });
  });

  describe('membership status, access policy and API keys', () => {
    it('refuses deactivated and invited members', async () => {
      memberAs('ADMIN', 'DEACTIVATED');
      await expect(perms.canActivate(ctx('createWorkspace', orgReq()))).rejects.toMatchObject({
        status: 403,
        response: { code: 'MEMBERSHIP_DEACTIVATED' },
      });
      memberAs('ADMIN', 'INVITED');
      await expect(perms.canActivate(ctx('createWorkspace', orgReq()))).rejects.toMatchObject({
        response: { code: 'INVITATION_PENDING' },
      });
    });

    it('applies the organization access policy with the caller ip and user', async () => {
      memberAs('ADMIN');
      const req = { ...orgReq(), ip: '203.0.113.9' };
      await perms.canActivate(ctx('createWorkspace', req));
      expect(assertPolicy).toHaveBeenCalledWith(ORG, '203.0.113.9', USER.id);
    });

    it('authorises organization API keys by scope only and refuses @Roles routes', async () => {
      const apiKey = { id: 'k1', organizationId: ORG, kind: 'ORGANIZATION', userId: null, name: 'ci', scopes: ['workspace:create'] };
      const req = { params: {}, headers: {}, apiKey };
      await expect(perms.canActivate(ctx('createWorkspace', req))).resolves.toBe(true);
      expect(findUnique).not.toHaveBeenCalled();
      await expect(roles.canActivate(ctx('adminOnly', { params: {}, headers: {}, apiKey }))).rejects.toMatchObject({
        response: { code: 'API_KEY_FORBIDDEN' },
      });
      await expect(perms.canActivate(ctx('billing', { params: {}, headers: {}, apiKey }))).rejects.toMatchObject({
        response: { code: 'API_KEY_SCOPE_MISSING' },
      });
    });

    it('refuses an API key used against another organization', async () => {
      const apiKey = { id: 'k1', organizationId: ORG, kind: 'ORGANIZATION', userId: null, name: 'ci', scopes: ['org:read'] };
      const other = '22222222-2222-4222-8222-222222222222';
      await expect(
        perms.canActivate(ctx('createWorkspace', { params: { organizationId: other }, headers: {}, apiKey })),
      ).rejects.toMatchObject({ status: 403, response: { code: 'NOT_A_MEMBER' } });
    });

    it('caps personal access tokens by their scopes', async () => {
      memberAs('OWNER');
      const apiKey = { id: 'k2', organizationId: ORG, kind: 'PERSONAL', userId: USER.id, name: 'cli', scopes: ['org:read'] };
      await expect(perms.canActivate(ctx('createWorkspace', { ...orgReq(), apiKey }))).rejects.toMatchObject({
        response: { code: 'API_KEY_SCOPE_MISSING' },
      });
    });
  });

  describe('effective permissions', () => {
    it('adds custom-role and ALLOW permissions, removes DENY ones, never strips OWNER', () => {
      const viewer = computeEffectivePermissions('VIEWER', {
        rolePermissions: ['reports:approve'],
        allow: ['member:invite'],
        deny: ['org:read'],
      });
      expect(viewer.has('reports:approve')).toBe(true);
      expect(viewer.has('member:invite')).toBe(true);
      expect(viewer.has('org:read')).toBe(false);
      expect(computeEffectivePermissions('OWNER', { deny: ['org:delete'] }).has('org:delete')).toBe(true);
    });
  });

  describe('permission map', () => {
    it('is hierarchical', () => {
      expect(roleSatisfies('OWNER', 'VIEWER')).toBe(true);
      expect(roleSatisfies('VIEWER', 'MEMBER')).toBe(false);
      const order: Role[] = ['VIEWER', 'MEMBER', 'MANAGER', 'ADMIN', 'OWNER'];
      for (let i = 1; i < order.length; i++) {
        for (const p of permissionsFor(order[i - 1])) expect(hasPermission(order[i], p)).toBe(true);
      }
      expect(hasPermission('ADMIN', 'org:delete')).toBe(false);
      expect(hasPermission('OWNER', 'org:delete')).toBe(true);
    });
  });
});
