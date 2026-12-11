import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { ROLE_RANK, roleSatisfies, type Role } from '../rbac/rbac.js';
import { MembershipResolver } from './membership-resolver.service.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly memberships: MembershipResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!roles || roles.length === 0) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const membership = await this.memberships.resolve(req);
    // Least privileged listed role is the threshold.
    const required = roles.reduce((min, r) => (ROLE_RANK[r] < ROLE_RANK[min] ? r : min));
    if (!roleSatisfies(membership.role, required)) {
      throw new ForbiddenException({
        message: `Requires ${required} role or higher`,
        code: 'INSUFFICIENT_ROLE',
        details: { required, actual: membership.role },
      });
    }
    return true;
  }
}
