/**
 * Core tables of the mock database: the rows every module joins against (accounts, memberships,
 * departments, teams, custom roles) plus the shared activity / audit logs.
 *
 * Rows are normalised like the real database; handlers turn them into API shapes with the view
 * helpers in ./views.ts. Module-specific tables (files, invoices, webhooks …) are declared by each
 * module in src/services/mock/modules/* and stored next to these.
 */
import type { SystemRole } from "@/shared/models/types";
import type { ActivityDetail } from "@/features/foundation/activity/models/types";
import type { AuditDetail } from "@/features/foundation/audit/models/types";
import type { AppRole } from "@/services/auth/roles";
import type { OrganizationSize } from "@/services/api/types";

export interface OrganizationRow {
  id: string;
  name: string;
  slug: string;
  size: OrganizationSize | null;
  industry: string | null;
  logoUrl: string | null;
  primaryColor: string | null;
  planKey: string;
  createdAt: string;
  updatedAt: string;
}

/** A person's login account (global, like the `users` table). */
export interface AccountRow {
  id: string;
  email: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  phone: string | null;
  /** Plain text: dummy development credentials only. */
  password: string | null;
  emailVerified: boolean;
  mfaEnabled: boolean;
  /** Platform role shown on the profile; SUPER_ADMIN is the only one beyond organization roles. */
  appRole: AppRole | null;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type MembershipStatus = "INVITED" | "ACTIVE" | "DEACTIVATED";

/** Account ⇄ organization, with everything organization-specific about the person. */
export interface MembershipRow {
  id: string;
  organizationId: string;
  userId: string;
  role: SystemRole;
  status: MembershipStatus;
  jobTitle: string | null;
  departmentId: string | null;
  customRoleIds: string[];
  /** Per-user permission overrides */
  allow: string[];
  deny: string[];
  invitedById: string | null;
  invitationExpiresAt: string | null;
  joinedAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentRow {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  headUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TeamRow {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  departmentId: string | null;
  managerUserId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TeamMemberRow {
  teamId: string;
  userId: string;
  addedAt: string;
}

export interface CustomRoleRow {
  id: string;
  organizationId: string;
  key: string;
  name: string;
  description: string | null;
  color: string;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
}

/** Stored log rows are the API's detail shape plus the tenant they belong to. */
export type ActivityRow = ActivityDetail & { organizationId: string | null; userId: string | null };
export type AuditRow = AuditDetail & { organizationId: string };

export interface CoreTables {
  organizations: OrganizationRow[];
  accounts: AccountRow[];
  memberships: MembershipRow[];
  departments: DepartmentRow[];
  teams: TeamRow[];
  teamMembers: TeamMemberRow[];
  customRoles: CustomRoleRow[];
  activity: ActivityRow[];
  audit: AuditRow[];
}

/** The whole mock database: core tables plus module tables (see `table()`). */
export type MockDb = CoreTables & { version: number; seededAt: string } & Record<string, unknown>;

/** A module's table, created empty on first use. `table<FileRow>(db, "files")` */
export function table<T>(db: MockDb, name: string): T[] {
  if (!Array.isArray(db[name])) (db as Record<string, unknown>)[name] = [];
  return db[name] as T[];
}

/**
 * A per-organization singleton (billing account, AI defaults, security policy …), created from
 * `defaults` the first time an organization asks for it, so new organizations work immediately.
 */
export function singleton<T extends object>(db: MockDb, name: string, organizationId: string, defaults: (organizationId: string) => T): T {
  const map = ((db as Record<string, unknown>)[name] ??= {}) as Record<string, T>;
  return (map[organizationId] ??= defaults(organizationId));
}

/** A sign-in session (devices / active sessions). The browser's own one is `readSession().id`. */
export interface SessionRow {
  id: string;
  userId: string;
  userAgent: string | null;
  ip: string | null;
  /** e.g. "Bengaluru, IN" */
  location: string | null;
  rememberMe: boolean;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}
