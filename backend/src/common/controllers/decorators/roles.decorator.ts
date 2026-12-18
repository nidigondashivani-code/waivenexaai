import { SetMetadata } from '@nestjs/common';
import type { Role } from '#common/services/rbac/rbac.js';

export const ROLES_KEY = 'rbac:roles';
/**
 * Require a minimum organization role (hierarchical: OWNER > ADMIN > MEMBER > VIEWER).
 * When several roles are passed, the least privileged one is the threshold.
 * The organization is resolved from `:organizationId` / `:orgId` route param or `x-organization-id` header.
 */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
