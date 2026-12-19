import type { DashboardOverview as Overview } from '@wavenexa/types';
import type { ActivityView } from '#app/services/activity/activity-query.service.js';

export type { DailyPoint, SecurityCheck } from '@wavenexa/types';

/** GET organizations/:id/dashboard/overview, before dates are serialised. */
export type DashboardOverview = Overview<ActivityView, Date>;
