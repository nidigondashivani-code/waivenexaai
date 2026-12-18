import { SetMetadata } from '@nestjs/common';
import type { Permission } from '#common/services/rbac/rbac.js';

export const PERMISSIONS_KEY = 'rbac:permissions';
/** Require ALL listed permissions in the resolved organization. */
export const Permissions = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);
