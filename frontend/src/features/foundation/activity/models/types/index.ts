import type { UserSummary } from "@/shared/models/types";

export type ActivityCategory = "AUTH" | "USER" | "ORGANIZATION" | "API" | "SYSTEM" | "SECURITY";

export interface LogActor {
  type: "user" | "api_key" | "system";
  user: UserSummary | null;
  apiKeyId: string | null;
  /** Email / key label captured when the entry was written */
  label: string | null;
}

export interface ActivityEntry {
  id: string;
  category: ActivityCategory;
  action: string;
  description: string;
  actor: LogActor;
  target: { type: string; id: string } | null;
  ip: string | null;
  userAgent: string | null;
  browser: string | null;
  /** "account" = sign-in / sign-out style entries not tied to one organization */
  scope: "organization" | "account";
  createdAt: string;
}

export interface ActivityDetail extends ActivityEntry {
  metadata: Record<string, unknown> | null;
}

export interface ActivityFacets {
  categories: { value: ActivityCategory; label: string }[];
  actions: { value: string; label: string; group: string; category: ActivityCategory }[];
}

/** Filters shared by the list and the CSV export (`?category=&action=&actorUserId=&from=&to=&search=`). */
export interface LogFilters {
  search: string;
  category?: string;
  action?: string;
  actorUserId?: string;
  /** YYYY-MM-DD */
  from?: string;
  /** YYYY-MM-DD */
  to?: string;
}
