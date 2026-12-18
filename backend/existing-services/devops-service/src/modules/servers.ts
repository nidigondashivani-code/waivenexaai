import type { Services } from '../app.ts';
import type { Router } from '../http/router.ts';

/** Servers = Kubernetes nodes, or the Docker host. Live utilisation is under /metrics/cpu|memory|disk. */
export function register(router: Router, { orchestrator }: Services): void {
  router.get('/servers', { role: 'viewer' }, () => orchestrator.listServers());
}
