import type { Services } from '../app.ts';
import type { Router } from '../http/router.ts';
import { intQuery } from '../http/validate.ts';

/** Recent control-plane actions on this replica. The complete trail is in Loki (`msg="audit"`). Admin only. */
export function register(router: Router, { audit }: Services): void {
  router.get('/audit', { role: 'admin' }, (ctx) =>
    audit.recent(intQuery(ctx.query, 'limit', 100, 1, 500), {
      actor: ctx.query.get('actor') ?? undefined,
      action: ctx.query.get('action') ?? undefined,
      result: ctx.query.get('result') ?? undefined,
    }),
  );
}
