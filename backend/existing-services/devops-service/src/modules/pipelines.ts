import type { Services } from '../app.ts';
import type { Router } from '../http/router.ts';
import { intQuery } from '../http/validate.ts';

/** CI/CD pipeline runs from the configured provider (GitHub Actions, GitLab CI, Azure DevOps, Jenkins). */
export function register(router: Router, { pipelines }: Services): void {
  router.get('/pipelines', { role: 'viewer' }, async (ctx) => {
    const runs = await pipelines.list(intQuery(ctx.query, 'limit', 20, 1, 100));
    const status = ctx.query.get('status');
    return { provider: pipelines.provider, runs: status ? runs.filter((r) => r.status === status) : runs };
  });

  router.get('/pipelines/:id', { role: 'viewer' }, (ctx) => pipelines.get(ctx.params.id as string));
}
