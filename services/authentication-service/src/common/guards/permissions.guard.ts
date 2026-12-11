import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator.js';
import { hasPermission, type Permission } from '../rbac/rbac.js';
import { MembershipResolver } from './membership-resolver.service.js';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly memberships: MembershipResolver,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<Permission[] | undefined>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const membership = await this.memberships.resolve(req);
    const missing = required.filter((p) => !hasPermission(membership.role, p));
    if (missing.length > 0) {
      throw new ForbiddenException({
        message: `Missing permission: ${missing.join(', ')}`,
        code: 'INSUFFICIENT_PERMISSIONS',
        details: { missing, role: membership.role },
      });
    }
    return true;
  }
}
