import type { DashboardOverview as Overview } from "@wavenexa/shared-types";
import type { ActivityEntry } from "@/modules/foundation/activity/types";

export type { DailyPoint, SecurityCheck } from "@wavenexa/shared-types";

/** Contract of GET /organizations/:id/dashboard/overview. Sections the caller can't read are absent. */
export type DashboardOverview = Overview<ActivityEntry>;
