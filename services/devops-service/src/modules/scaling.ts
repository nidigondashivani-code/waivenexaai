import type { Services } from '../app.ts';
import type { Router } from '../http/router.ts';

/** Autoscaler state: HorizontalPodAutoscalers and, when KEDA is installed, ScaledObjects (CPU, memory, request rate, queue depth). */
export function register(router: Router, { orchestrator }: Services): void {
  router.get('/scaling', { role: 'viewer' }, () => orchestrator.listScaling());
}
