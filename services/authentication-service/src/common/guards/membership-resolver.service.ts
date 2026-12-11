import { BadRequestException, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import type { ResolvedMembership } from '../http/express-augment.js';

export const ORG_HEADER = 'x-organization-id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Resolves (and caches on the request) the caller's membership in the targeted organization. */
@Injectable()
export class MembershipResolver {
  constructor(private readonly prisma: PrismaService) {}

  resolveOrganizationId(req: Request): string | null {
    const params = (req.params ?? {}) as Record<string, string | undefined>;
    const fromParam = params.organizationId ?? params.orgId;
    const header = req.headers[ORG_HEADER];
    const fromHeader = typeof header === 'string' ? header : undefined;
    return fromParam ?? fromHeader ?? null;
  }

  async resolve(req: Request): Promise<ResolvedMembership> {
    if (req.membership) return req.membership;
    const user = req.user as AuthUser | undefined;
    if (!user) throw new UnauthorizedException({ message: 'Authentication required', code: 'UNAUTHENTICATED' });

    const organizationId = this.resolveOrganizationId(req);
    if (!organizationId) {
      throw new BadRequestException({
        message: `Organization context required (route param or ${ORG_HEADER} header)`,
        code: 'ORGANIZATION_REQUIRED',
      });
    }
    if (!UUID.test(organizationId)) {
      throw new BadRequestException({ message: 'Invalid organization id', code: 'ORGANIZATION_INVALID' });
    }

    const membership = await this.prisma.membership.findUnique({
      where: { userId_organizationId: { userId: user.id, organizationId } },
    });
    if (!membership) {
      throw new ForbiddenException({
        message: 'You are not a member of this organization',
        code: 'NOT_A_MEMBER',
      });
    }
    req.membership = {
      id: membership.id,
      userId: membership.userId,
      organizationId: membership.organizationId,
      role: membership.role,
    };
    return req.membership;
  }
}
