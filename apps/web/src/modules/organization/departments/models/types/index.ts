import type { UserSummary } from "@/shared/models/types";

export interface Department {
  id: string;
  name: string;
  description: string | null;
  head: UserSummary | null;
  memberCount: number;
  teamCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface DepartmentDetail extends Department {
  members: UserSummary[];
}
