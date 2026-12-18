import type { Services } from '../app.ts';
import type { Router } from '../http/router.ts';
import { intQuery, timeRange } from '../http/validate.ts';

/**
 * Centralized log search over every service. Filters: service, level, environment (defaults to this
 * deployment's APP_ENV), organizationId, requestId, contains, since | start/end, limit.
 */
export function register(router: Router, { logs, config }: Services): void {
  router.get('/logs', { role: 'viewer' }, async (ctx) => {
    const q = ctx.query;
    const { startNs, endNs } = timeRange(q);
    const limit = intQuery(q, 'limit', 200, 1, 5000);
    const entries = await logs.query({
      service: q.get('service') ?? undefined,
      level: q.get('level') ?? undefined,
      environment: q.get('environment') ?? config.appEnv,
      organizationId: q.get('organizationId') ?? undefined,
      requestId: q.get('requestId') ?? undefined,
      contains: q.get('contains') ?? undefined,
      startNs,
      endNs,
      limit,
    });
    return { count: entries.length, entries };
  });
}
