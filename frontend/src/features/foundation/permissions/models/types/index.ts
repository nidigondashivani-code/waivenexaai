import type { SystemRole, UserSummary } from "@/shared/models/types";

export interface CatalogEntry {
  key: string;
  name: string;
  module: string;
  description: string | null;
  /** Defined by the platform (read-only) vs. by this organization */
  system: boolean;
  action: string | null;
  /** Custom permission id */
  id: string | null;
}

export interface CatalogGroup {
  module: string;
  permissions: CatalogEntry[];
}

export interface PermissionCatalog {
  groups: CatalogGroup[];
  total: number;
  systemCount: number;
  customCount: number;
}

export interface CustomPermission {
  id: string;
  key: string;
  name: string;
  module: string;
  description: string | null;
  roleCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface MatrixRole {
  id: string;
  key: string;
  name: string;
  description: string | null;
  color: string | null;
  system: boolean;
  editable: boolean;
  permissions: string[];
}

export interface PermissionMatrix {
  groups: CatalogGroup[];
  roles: MatrixRole[];
}

export interface MatrixChange {
  roleId: string;
  permission: string;
  granted: boolean;
}

export type PermissionSource = "BASE_ROLE" | "CUSTOM_ROLE" | "ALLOW" | "DENY";
export type OverrideEffect = "ALLOW" | "DENY";

export interface EffectivePermission extends CatalogEntry {
  granted: boolean;
  sources: PermissionSource[];
  /** Custom roles granting it */
  roles: string[];
}

export interface PermissionOverride {
  id: string;
  permission: string;
  effect: OverrideEffect;
  name: string;
  module: string | null;
  createdAt: string;
}

export interface EffectivePermissions {
  user: UserSummary;
  membershipId: string;
  role: SystemRole;
  roleName: string;
  status: string;
  restrictable: boolean;
  customRoles: { id: string; key: string; name: string; color: string; assignedAt: string }[];
  overrides: PermissionOverride[];
  grantedCount: number;
  permissions: EffectivePermission[];
}
