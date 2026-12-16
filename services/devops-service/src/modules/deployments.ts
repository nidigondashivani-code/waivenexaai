import type { Services } from '../app.ts';
import type { Router } from '../http/router.ts';
import { body, optionalInt, requiredInt } from '../http/validate.ts';

const MAX_REPLICAS = 100;

export function register(router: Router, { orchestrator }: Services): void {
  router.get('/deployments', { role: 'viewer' }, () => orchestrator.listDeployments());

  router.get('/deployments/:name', { role: 'viewer' }, (ctx) => orchestrator.getDeployment(ctx.params.name as string));

  router.post('/deployments/:name/restart', { role: 'operator', audit: 'deployment.restart' }, async (ctx) => {
    ctx.status = 202;
    return orchestrator.restartDeployment(ctx.params.name as string);
  });

  router.post('/deployments/:name/scale', { role: 'operator', audit: 'deployment.scale' }, async (ctx) => {
    const replicas = requiredInt(body(ctx.body), 'replicas', 0, MAX_REPLICAS);
    ctx.status = 202;
    return orchestrator.scaleDeployment(ctx.params.name as string, replicas);
  });

  router.post('/deployments/:name/rollback', { role: 'operator', audit: 'deployment.rollback' }, async (ctx) => {
    const revision = optionalInt(body(ctx.body), 'revision', 1, Number.MAX_SAFE_INTEGER);
    ctx.status = 202;
    return orchestrator.rollbackDeployment(ctx.params.name as string, revision);
  });
}
