import type { UserSummary } from "@/shared/models/types";

export type WorkspaceStatus = "ACTIVE" | "ARCHIVED";
export type WorkspaceRole = "ADMIN" | "MEMBER" | "VIEWER";

export interface Workspace {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  status: WorkspaceStatus;
  archivedAt: string | null;
  memberCount: number;
  color: string;
  icon: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PreferenceValue = string | number | boolean;

export interface WorkspaceSettings {
  workspaceId: string;
  timezone: string | null;
  defaultLanguage: string | null;
  color: string;
  icon: string | null;
  allowMemberInvites: boolean;
  preferences: Record<string, PreferenceValue>;
  updatedAt: string | null;
}

export interface WorkspaceDetail extends Workspace {
  settings: WorkspaceSettings;
}

export interface WorkspaceMember {
  user: UserSummary;
  role: WorkspaceRole;
  addedById: string | null;
  addedAt: string;
}

export const WORKSPACE_ROLE_LABELS: Record<WorkspaceRole, string> = { ADMIN: "Admin", MEMBER: "Member", VIEWER: "Viewer" };
