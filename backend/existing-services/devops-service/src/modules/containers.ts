import type { Services } from '../app.ts';
import type { Router } from '../http/router.ts';

/**
 * Containers across the runtime. In Kubernetes the id is `<pod>:<container>` and a restart replaces the pod;
 * in Docker the id is the container id or name.
 */
export function register(router: Router, { orchestrator }: Services): void {
  router.get('/containers', { role: 'viewer' }, async (ctx) => {
    const service = ctx.query.get('service');
    const list = await orchestrator.listContainers();
    return service ? list.filter((c) => c.service === service) : list;
  });

  router.get('/containers/:id', { role: 'viewer' }, (ctx) => orchestrator.getContainer(ctx.params.id as string));

  router.post('/containers/:id/restart', { role: 'operator', audit: 'container.restart' }, async (ctx) => {
    ctx.status = 202;
    return orchestrator.restartContainer(ctx.params.id as string);
  });
}
