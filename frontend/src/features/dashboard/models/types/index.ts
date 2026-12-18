import type { DashboardOverview as Overview } from "@wavenexa/types";
import type { ActivityEntry } from "@/features/foundation/activity/models/types";

export type { DailyPoint, SecurityCheck } from "@wavenexa/types";

/** Contract of GET /organizations/:id/dashboard/overview. Sections the caller can't read are absent. */
export type DashboardOverview = Overview<ActivityEntry>;
