import type { SystemRole, UserSummary } from "@/shared/models/types";

export interface SystemRoleInfo {
  id: SystemRole;
  key: SystemRole;
  name: string;
  description: string;
  rank: number;
  permissions: string[];
  memberCount: number;
  system: true;
}

export interface CustomRole {
  id: string;
  key: string;
  name: string;
  description: string | null;
  color: string;
  permissions: string[];
  memberCount: number;
  system: false;
  createdAt: string;
  updatedAt: string;
}

export interface RolesResponse {
  system: SystemRoleInfo[];
  custom: CustomRole[];
}

export interface RoleMember extends UserSummary {
  membershipId: string | null;
  role: SystemRole | null;
  status: string | null;
  jobTitle: string | null;
  assignedAt: string;
}

/** Which role the members drawer shows: a system role key or a custom role. */
export type RoleRef = { kind: "system"; role: SystemRoleInfo } | { kind: "custom"; role: CustomRole };
