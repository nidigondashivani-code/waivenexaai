import type { SystemRole } from "@/shared/models/types";

export type MemberStatus = "INVITED" | "ACTIVE" | "DEACTIVATED";

export interface NamedRef {
  id: string;
  name: string;
}

export interface CustomRoleRef extends NamedRef {
  key: string;
  color: string;
}

/** A person in the organization (Membership joined to User). `id` is the user id. */
export interface Member {
  id: string;
  membershipId: string;
  email: string;
  name: string;
  firstName: string | null;
  lastName: string | null;
  avatarUrl: string | null;
  phone: string | null;
  jobTitle: string | null;
  role: SystemRole;
  roleName: string;
  status: MemberStatus;
  department: NamedRef | null;
  teams: NamedRef[];
  customRoles: CustomRoleRef[];
  emailVerified: boolean;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  joinedAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemberDetail extends Member {
  permissionOverrides: { allow: string[]; deny: string[] };
  effectivePermissions: string[];
  workspaces: { id: string; name: string; slug: string; status: string; role: string }[];
  invitation: {
    id: string;
    createdAt: string;
    expiresAt: string;
    expired: boolean;
    invitedBy: { id: string; name: string; email: string } | null;
  } | null;
}

export interface BulkResult {
  userId: string;
  ok: boolean;
  code?: string;
  message?: string;
}

export interface ImportRowResult {
  row: number;
  email: string | null;
  status: "invited" | "skipped" | "failed";
  code?: string;
  message?: string;
  userId?: string;
}

export interface ImportSummary {
  total: number;
  invited: number;
  skipped: number;
  failed: number;
  results: ImportRowResult[];
}

/** Public preview of an invitation link (`GET /invitations/preview`). */
export interface InvitationPreview {
  email: string;
  role: SystemRole;
  roleName: string;
  organization: { id: string; name: string; slug: string; logoUrl: string | null; primaryColor: string | null };
  departmentName?: string | null;
  invitedBy: { name: string } | null;
  expiresAt: string;
  accountExists: boolean;
}
