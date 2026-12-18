import type { Services } from '../app.ts';
import { badRequest } from '../http/errors.ts';
import type { Router } from '../http/router.ts';
import { intQuery, LABEL_SELECTOR } from '../http/validate.ts';

export function register(router: Router, { orchestrator }: Services): void {
  router.get('/pods', { role: 'viewer' }, (ctx) => {
    const selector = ctx.query.get('selector') ?? (ctx.query.get('app') ? `app.kubernetes.io/name=${ctx.query.get('app')}` : undefined);
    if (selector && !LABEL_SELECTOR.test(selector)) throw badRequest('INVALID_QUERY', 'selector must be a Kubernetes label selector');
    return orchestrator.listPods(selector);
  });

  router.get('/pods/:name', { role: 'viewer' }, (ctx) => orchestrator.getPod(ctx.params.name as string));

  router.get('/pods/:name/logs', { role: 'viewer' }, async (ctx) => {
    const container = ctx.query.get('container') ?? undefined;
    if (container && !/^[a-z0-9][a-z0-9-]{0,62}$/.test(container)) throw badRequest('INVALID_QUERY', 'container is invalid');
    const tailLines = intQuery(ctx.query, 'tail', 200, 1, 5000);
    const sinceSeconds = ctx.query.has('sinceSeconds') ? intQuery(ctx.query, 'sinceSeconds', 3600, 1, 30 * 86400) : undefined;
    const text = await orchestrator.podLogs(ctx.params.name as string, { container, tailLines, sinceSeconds });
    const lines = text.split('\n').filter(Boolean);
    return { pod: ctx.params.name, container: container ?? null, lines };
  });
}
