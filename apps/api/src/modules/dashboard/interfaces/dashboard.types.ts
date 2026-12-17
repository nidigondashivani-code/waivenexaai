import type { DashboardOverview as Overview } from '@wavenexa/types';
import type { ActivityView } from '#modules/foundation/activity/services/activity-query.service.js';

export type { DailyPoint, SecurityCheck } from '@wavenexa/types';

/** GET organizations/:id/dashboard/overview, before dates are serialised. */
export type DashboardOverview = Overview<ActivityView, Date>;
