import type { Role } from '../rbac/rbac.js';

export interface ResolvedMembership {
  id: string;
  userId: string;
  organizationId: string;
  role: Role;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      /** Correlation id set by RequestIdMiddleware. */
      id?: string;
      /** Membership resolved by RolesGuard / PermissionsGuard. */
      membership?: ResolvedMembership;
    }
  }
}

export {};
