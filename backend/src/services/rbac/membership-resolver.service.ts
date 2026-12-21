import { BadRequestException, ForbiddenException, UnauthorizedException } from '#app/utils/http-exceptions.js';
import type { Role } from '#app/constants/rbac.js';
import type { AuthUser } from '#app/types/auth-user.js';
import type { Request } from 'express';
import { RequestContext } from '#app/utils/request-context.js';
import { seesEverySector, type SectorScope } from '#app/utils/sector-scope.js';
import type { ResolvedMembership } from '#app/types/express-augment.js';
import { getRequestMeta } from '#app/utils/request-meta.js';
import { PermissionResolver } from './permission-resolver.service.js';
import { AccessPolicyService } from '#app/services/security/access-policy.service.js';
import { MembershipRepository } from '#app/repositories/common/membership.repository.js';

export const ORG_HEADER = 'x-organization-id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves (and caches on the request) the caller's standing in the targeted organization:
 * membership status, base role and effective permissions, after applying the organization's access
 * policy (IP rules, required 2FA). Works for user sessions, personal access tokens and org API keys.
 */
export class MembershipResolver {
  constructor(
    private readonly memberships: MembershipRepository,
    private readonly permissions: PermissionResolver,
    private readonly policy: AccessPolicyService,
  ) {}

  resolveOrganizationId(req: Request): string | null {
    const params = (req.params ?? {}) as Record<string, string | undefined>;
    const fromParam = params.organizationId ?? params.orgId;
    const header = req.headers[ORG_HEADER];
    const fromHeader = typeof header === 'string' ? header : undefined;
    // API keys belong to exactly one organization: it is the default context.
    return fromParam ?? fromHeader ?? req.apiKey?.organizationId ?? null;
  }

  async resolve(req: Request): Promise<ResolvedMembership> {
    if (req.membership) return req.membership;
    const organizationId = this.resolveOrganizationId(req);
    const user = req.user as AuthUser | undefined;
    if (!user && !req.apiKey) throw new UnauthorizedException({ message: 'Authentication required', code: 'UNAUTHENTICATED' });
    if (!organizationId) {
      throw new BadRequestException({
        message: `Organization context required (route param or ${ORG_HEADER} header)`,
        code: 'ORGANIZATION_REQUIRED',
      });
    }
    if (!UUID.test(organizationId)) {
      throw new BadRequestException({ message: 'Invalid organization id', code: 'ORGANIZATION_INVALID' });
    }
    if (req.apiKey && req.apiKey.organizationId !== organizationId) {
      throw new ForbiddenException({ message: 'This API key belongs to another organization', code: 'NOT_A_MEMBER' });
    }

    const ip = getRequestMeta(req).ip;
    let resolved: ResolvedMembership;
    // Suspended by the platform: closed to everyone, API keys included, until it is reactivated.
    const suspended = async () => {
      if ((await this.memberships.organizationStatus(organizationId)) === 'SUSPENDED') {
        throw new ForbiddenException({ message: 'This organization has been suspended. Contact GAVOX AI support.', code: 'ORGANIZATION_SUSPENDED' });
      }
    };

    if (req.apiKey && req.apiKey.kind === 'ORGANIZATION') {
      await suspended();
      await this.policy.assert(organizationId, ip, null);
      resolved = {
        id: null,
        userId: null,
        organizationId,
        // API keys authorize through their scopes; MEMBER is the least-privileged
        // organization role now that the separate VIEWER role has been removed.
        role: 'MEMBER',
        permissions: new Set(req.apiKey.scopes),
        sector: { all: true, userId: null, departmentIds: [] },
        principal: 'api_key',
      };
    } else {
      const userId = user!.id;
      const membership = await this.memberships.findByUserAndOrganization(userId, organizationId);
      if (!membership) {
        throw new ForbiddenException({ message: 'You are not a member of this organization', code: 'NOT_A_MEMBER' });
      }
      if (membership.status !== 'ACTIVE') {
        throw new ForbiddenException(
          membership.status === 'DEACTIVATED'
            ? { message: 'Your access to this organization has been deactivated', code: 'MEMBERSHIP_DEACTIVATED' }
            : { message: 'Accept your invitation to access this organization', code: 'INVITATION_PENDING' },
        );
      }
      await suspended();
      await this.policy.assert(organizationId, ip, userId);
      let permissions = await this.permissions.forMember(organizationId, userId, membership.role);
      // Personal access tokens are capped by their scopes.
      if (req.apiKey) {
        const scopes = new Set(req.apiKey.scopes);
        permissions = new Set([...permissions].filter((p) => scopes.has(p)));
      }
      resolved = {
        id: membership.id,
        userId,
        organizationId,
        role: membership.role,
        permissions,
        sector: await this.sectorOf(userId, organizationId, membership),
        principal: req.apiKey ? 'api_key' : 'user',
      };
    }
    req.membership = resolved;
    RequestContext.patch({ organizationId, sector: resolved.sector });
    return resolved;
  }

  /** Read on every request (never cached), so moving someone to another department takes effect at once. */
  private async sectorOf(userId: string, organizationId: string, m: { role: Role; departmentId: string | null }): Promise<SectorScope> {
    if (seesEverySector(m.role)) return { all: true, userId, departmentIds: [] };
    const viaTeams = await this.memberships.teamDepartmentIds(userId, organizationId);
    return { all: false, userId, departmentIds: [...new Set([...(m.departmentId ? [m.departmentId] : []), ...viaTeams])] };
  }
}
