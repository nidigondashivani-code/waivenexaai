import type { DashboardOverview as Overview } from '@wavenexa/shared-types';
import type { ActivityView } from '../../activity/services/activity-query.service.js';

export type { DailyPoint, SecurityCheck } from '@wavenexa/shared-types';

/** GET organizations/:id/dashboard/overview, before dates are serialised. */
export type DashboardOverview = Overview<ActivityView, Date>;
