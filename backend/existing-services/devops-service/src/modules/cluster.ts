import type { Services } from '../app.ts';
import { probeAll } from '../health/targets.ts';
import type { ProbeResult } from '../health/targets.ts';
import type { Router } from '../http/router.ts';
import type { DeploymentSummary } from '../providers/orchestrator.ts';

export type OverallStatus = 'healthy' | 'degraded' | 'unhealthy';

export interface ClusterHealth {
  status: OverallStatus;
  environment: string;
  orchestrator: { kind: string; reachable: boolean; detail: string };
  services: ProbeResult[];
  deployments: { total: number; available: number; degraded: string[]; unavailable: string[] } | null;
  checkedAt: string;
}

/** Aggregate: every configured probe plus the orchestrator's view of workload readiness. */
export async function clusterHealth(services: Services): Promise<ClusterHealth> {
  const { orchestrator, healthTargets, config } = services;
  const [probes, ping, deployments] = await Promise.all([
    probeAll(healthTargets, config.healthTimeoutMs),
    orchestrator.ping(),
    orchestrator.kind === 'none' ? Promise.resolve(null) : orchestrator.listDeployments().catch(() => null as DeploymentSummary[] | null),
  ]);

  const workloads = deployments?.filter((d) => d.status !== 'scaled-down') ?? null;
  const summary = workloads
    ? {
        total: workloads.length,
        available: workloads.filter((d) => d.status === 'available' || d.status === 'progressing').length,
        degraded: workloads.filter((d) => d.status === 'degraded').map((d) => d.name),
        unavailable: workloads.filter((d) => d.status === 'unavailable').map((d) => d.name),
      }
    : null;

  const down = probes.filter((p) => p.status === 'down').length;
  let status: OverallStatus = 'healthy';
  if (!ping.ok || down > 0 || (summary && (summary.degraded.length > 0 || summary.unavailable.length > 0))) status = 'degraded';
  if ((probes.length > 0 && down === probes.length) || (summary && summary.total > 0 && summary.available === 0)) status = 'unhealthy';

  return {
    status,
    environment: config.appEnv,
    orchestrator: { kind: orchestrator.kind, reachable: ping.ok, detail: ping.detail },
    services: probes,
    deployments: summary,
    checkedAt: new Date().toISOString(),
  };
}

export function register(router: Router, services: Services): void {
  router.get('/cluster/health', { role: 'viewer' }, async (ctx) => {
    const health = await clusterHealth(services);
    // 200 even when unhealthy: this endpoint reports health, it is not itself a probe.
    ctx.status = 200;
    return health;
  });
}
