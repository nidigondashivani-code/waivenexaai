import type { SystemRole, UserSummary } from "@/shared/models/types";

export interface Team {
  id: string;
  name: string;
  description: string | null;
  department: { id: string; name: string } | null;
  manager: UserSummary | null;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface TeamMember extends UserSummary {
  membershipId: string | null;
  role: SystemRole | null;
  status: string | null;
  jobTitle: string | null;
  isManager: boolean;
  addedAt: string;
}

export interface TeamDetail extends Team {
  members: TeamMember[];
}
