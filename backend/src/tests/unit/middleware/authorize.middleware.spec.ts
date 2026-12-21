import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Request, RequestHandler, Response } from 'express';
import { createRequirePermissions, createRequireRoles } from '#app/middleware/authorize.middleware.js';
import { MembershipResolver } from '#app/services/rbac/membership-resolver.service.js';
import { MembershipRepository } from '#app/repositories/common/membership.repository.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import { computeEffectivePermissions, hasPermission, permissionsFor, roleSatisfies, type Role } from '#app/constants/rbac.js';
import type { PermissionResolver } from '#app/services/rbac/permission-resolver.service.js';
import type { AccessPolicyService } from '#app/services/security/access-policy.service.js';

const ORG = '11111111-1111-4111-8111-111111111111';
const USER = { id: 'user-1', email: 'u@example.com', sessionId: 's-1' };

type Route = 'adminOnly' | 'memberOrAbove' | 'createWorkspace' | 'billing';
type FakeRequest = Record<string, unknown>;

/** Runs one middleware: resolves true when it calls next(), rejects with what it throws. */
async function run(middleware: RequestHandler, req: FakeRequest): Promise<boolean> {
  let allowed = false;
  await middleware(req as unknown as Request, {} as Response, () => { allowed = true; });
  return allowed;
}

const orgReq = () => ({ user: USER, params: { organizationId: ORG }, headers: {} });

describe('RBAC middleware', () => {
  let findUnique: jest.Mock<(args: unknown) => Promise<unknown>>;
  let check: (route: Route, req: FakeRequest) => Promise<boolean>;

  const memberAs = (role: Role | null, status = 'ACTIVE') =>
    findUnique.mockResolvedValue(role ? { id: 'm1', userId: USER.id, organizationId: ORG, role, status } : null);

  let assertPolicy: jest.Mock<(...args: unknown[]) => Promise<void>>;

  beforeEach(() => {
    findUnique = jest.fn<(args: unknown) => Promise<unknown>>();
    assertPolicy = jest.fn<(...args: unknown[]) => Promise<void>>().mockResolvedValue(undefined);
    const prisma = {
      membership: { findUnique },
      organization: { findUnique: async () => ({ status: 'ACTIVE' }) },
      teamMember: { findMany: async () => [] },
    } as unknown as PrismaService;
    const permissionResolver = {
      forMember: async (_org: string, _user: string, role: Role) => computeEffectivePermissions(role),
    } as unknown as PermissionResolver;
    const policy = { assert: assertPolicy } as unknown as AccessPolicyService;
    const resolver = new MembershipResolver(new MembershipRepository(prisma), permissionResolver, policy);
    const requireRoles = createRequireRoles(resolver);
    const requirePermissions = createRequirePermissions(resolver);
    const routes: Record<Route, RequestHandler> = {
      adminOnly: requireRoles('ADMIN'),
      memberOrAbove: requireRoles('MEMBER', 'OWNER'),
      createWorkspace: requirePermissions('workspace:create'),
      billing: requirePermissions('org:read', 'billing:manage'),
    };
    check = (route, req) => run(routes[route], req);
  });

  describe('requireRoles', () => {
    it.each<[Role, boolean]>([
      ['OWNER', true],
      ['ADMIN', true],
      ['MEMBER', false],
    ])('requireRoles(ADMIN) with %s -> %s', async (role, allowed) => {
      memberAs(role);
      const result = check('adminOnly', orgReq());
      if (allowed) await expect(result).resolves.toBe(true);
      else await expect(result).rejects.toMatchObject({ status: 403, response: { code: 'INSUFFICIENT_ROLE' } });
    });

    it('uses the least privileged listed role as threshold', async () => {
      memberAs('MEMBER');
      await expect(check('memberOrAbove', orgReq())).resolves.toBe(true);
    });

    it('resolves the organization from the x-organization-id header', async () => {
      memberAs('OWNER');
      const req: Record<string, unknown> = { user: USER, params: {}, headers: { 'x-organization-id': ORG } };
      await expect(check('adminOnly', req)).resolves.toBe(true);
      expect(findUnique).toHaveBeenCalledWith({
        where: { userId_organizationId: { userId: USER.id, organizationId: ORG } },
      });
      expect(req.membership).toMatchObject({ role: 'OWNER', organizationId: ORG });
    });

    it('400s without organization context, 403s for non-members', async () => {
      await expect(
        check('adminOnly', { user: USER, params: {}, headers: {} }),
      ).rejects.toMatchObject({ status: 400, response: { code: 'ORGANIZATION_REQUIRED' } });

      memberAs(null);
      await expect(check('adminOnly', orgReq())).rejects.toMatchObject({
        status: 403,
        response: { code: 'NOT_A_MEMBER' },
      });
    });

    it('rejects malformed organization ids', async () => {
      await expect(
        check('adminOnly', { user: USER, params: { organizationId: 'nope' }, headers: {} }),
      ).rejects.toMatchObject({ status: 400, response: { code: 'ORGANIZATION_INVALID' } });
    });

    it('401s when no user is attached', async () => {
      await expect(
        check('adminOnly', { params: { organizationId: ORG }, headers: {} }),
      ).rejects.toMatchObject({ status: 401 });
    });
  });

  describe('requirePermissions', () => {
    it.each<[Role, boolean]>([
      ['OWNER', true],
      ['ADMIN', true],
      ['MEMBER', false],
    ])('workspace:create with %s -> %s', async (role, allowed) => {
      memberAs(role);
      const result = check('createWorkspace', orgReq());
      if (allowed) await expect(result).resolves.toBe(true);
      else
        await expect(result).rejects.toMatchObject({ status: 403, response: { code: 'INSUFFICIENT_PERMISSIONS' } });
    });

    it('requires ALL listed permissions', async () => {
      memberAs('ADMIN');
      await expect(check('billing', orgReq())).rejects.toMatchObject({
        response: { details: { missing: ['billing:manage'] } },
      });
      memberAs('OWNER');
      await expect(check('billing', orgReq())).resolves.toBe(true);
    });

    it('reuses a membership already resolved on the request (one DB hit for both checks)', async () => {
      memberAs('ADMIN');
      const req = orgReq();
      await check('adminOnly', req);
      await check('createWorkspace', req);
      expect(findUnique).toHaveBeenCalledTimes(1);
    });
  });

  describe('membership status, access policy and API keys', () => {
    it('refuses deactivated and invited members', async () => {
      memberAs('ADMIN', 'DEACTIVATED');
      await expect(check('createWorkspace', orgReq())).rejects.toMatchObject({
        status: 403,
        response: { code: 'MEMBERSHIP_DEACTIVATED' },
      });
      memberAs('ADMIN', 'INVITED');
      await expect(check('createWorkspace', orgReq())).rejects.toMatchObject({
        response: { code: 'INVITATION_PENDING' },
      });
    });

    it('applies the organization access policy with the caller ip and user', async () => {
      memberAs('ADMIN');
      const req = { ...orgReq(), ip: '203.0.113.9' };
      await check('createWorkspace', req);
      expect(assertPolicy).toHaveBeenCalledWith(ORG, '203.0.113.9', USER.id);
    });

    it('authorises organization API keys by scope only and refuses requireRoles routes', async () => {
      const apiKey = { id: 'k1', organizationId: ORG, kind: 'ORGANIZATION', userId: null, name: 'ci', scopes: ['workspace:create'] };
      const req = { params: {}, headers: {}, apiKey };
      await expect(check('createWorkspace', req)).resolves.toBe(true);
      expect(findUnique).not.toHaveBeenCalled();
      await expect(check('adminOnly', { params: {}, headers: {}, apiKey })).rejects.toMatchObject({
        response: { code: 'API_KEY_FORBIDDEN' },
      });
      await expect(check('billing', { params: {}, headers: {}, apiKey })).rejects.toMatchObject({
        response: { code: 'API_KEY_SCOPE_MISSING' },
      });
    });

    it('refuses an API key used against another organization', async () => {
      const apiKey = { id: 'k1', organizationId: ORG, kind: 'ORGANIZATION', userId: null, name: 'ci', scopes: ['org:read'] };
      const other = '22222222-2222-4222-8222-222222222222';
      await expect(
        check('createWorkspace', { params: { organizationId: other }, headers: {}, apiKey }),
      ).rejects.toMatchObject({ status: 403, response: { code: 'NOT_A_MEMBER' } });
    });

    it('caps personal access tokens by their scopes', async () => {
      memberAs('OWNER');
      const apiKey = { id: 'k2', organizationId: ORG, kind: 'PERSONAL', userId: USER.id, name: 'cli', scopes: ['org:read'] };
      await expect(check('createWorkspace', { ...orgReq(), apiKey })).rejects.toMatchObject({
        response: { code: 'API_KEY_SCOPE_MISSING' },
      });
    });
  });

  describe('effective permissions', () => {
    it('adds custom-role and ALLOW permissions, removes DENY ones, never strips OWNER', () => {
      const member = computeEffectivePermissions('MEMBER', {
        rolePermissions: ['reports:approve'],
        allow: ['member:invite', 'team:update'],
        deny: ['org:read'],
      });
      expect(member.has('reports:approve')).toBe(true);
      expect(member.has('team:update')).toBe(true);
      expect(member.has('member:invite')).toBe(false);
      expect(member.has('org:read')).toBe(false);
      expect(computeEffectivePermissions('OWNER', { deny: ['org:delete'] }).has('org:delete')).toBe(true);
    });
  });

  it.each(['ADMIN', 'MEMBER'] as const)('keeps membership creation owner-only for %s', (role) => {
    const permissions = computeEffectivePermissions(role, { rolePermissions: ['member:invite'], allow: ['member:import'] });
    expect(permissions.has('member:invite')).toBe(false);
    expect(permissions.has('member:import')).toBe(false);
    expect(hasPermission('OWNER', 'member:invite')).toBe(true);
  });

  describe('permission map', () => {
    it('is hierarchical', () => {
      const order: Role[] = ['MEMBER', 'ADMIN', 'OWNER'];
      for (let i = 1; i < order.length; i++) {
        for (const p of permissionsFor(order[i - 1])) expect(hasPermission(order[i], p)).toBe(true);
      }
      expect(hasPermission('ADMIN', 'org:delete')).toBe(false);
      expect(hasPermission('OWNER', 'org:delete')).toBe(true);
    });
  });
});
