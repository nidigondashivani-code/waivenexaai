import type { Config } from './config.ts';
import { parseHealthTargets } from './health/targets.ts';
import type { HealthTarget } from './health/targets.ts';
import { AuditLog } from './http/audit.ts';
import { Authenticator } from './http/auth.ts';
import { RateLimiter } from './http/rate-limit.ts';
import { Router } from './http/router.ts';
import { register as alerts } from './modules/alerts.ts';
import { register as audit } from './modules/audit.ts';
import { register as backups } from './modules/backups.ts';
import { register as cluster } from './modules/cluster.ts';
import { register as containers } from './modules/containers.ts';
import { register as deployments } from './modules/deployments.ts';
import { register as logs } from './modules/logs.ts';
import { register as monitoring } from './modules/monitoring.ts';
import { register as pipelines } from './modules/pipelines.ts';
import { register as pods } from './modules/pods.ts';
import { register as scaling } from './modules/scaling.ts';
import { register as security } from './modules/security.ts';
import { register as servers } from './modules/servers.ts';
import { AlertmanagerClient } from './providers/alertmanager.ts';
import type { AlertSource } from './providers/alertmanager.ts';
import { createPipelineSource } from './providers/ci.ts';
import type { PipelineSource } from './providers/ci.ts';
import { DockerOrchestrator } from './providers/docker.ts';
import { KubernetesOrchestrator } from './providers/kubernetes.ts';
import { LokiClient } from './providers/loki.ts';
import type { LogSource } from './providers/loki.ts';
import { NoOrchestrator } from './providers/orchestrator.ts';
import type { Orchestrator } from './providers/orchestrator.ts';
import { PrometheusClient } from './providers/prometheus.ts';
import type { MetricsSource } from './providers/prometheus.ts';

/** Everything a module needs. Tests replace providers with fakes. */
export interface Services {
  config: Config;
  orchestrator: Orchestrator;
  metrics: MetricsSource;
  logs: LogSource;
  alerts: AlertSource;
  pipelines: PipelineSource;
  audit: AuditLog;
  healthTargets: HealthTarget[];
}

export interface App {
  services: Services;
  router: Router;
  authenticator: Authenticator;
  mutationLimiter: RateLimiter;
}

export function createOrchestrator(config: Config): Orchestrator {
  switch (config.orchestrator) {
    case 'kubernetes':
      return new KubernetesOrchestrator(config.kubernetes, config.upstreamTimeoutMs);
    case 'docker':
      return new DockerOrchestrator(config.docker, config.upstreamTimeoutMs);
    default:
      return new NoOrchestrator();
  }
}

export function createServices(config: Config, overrides: Partial<Services> = {}): Services {
  return {
    config,
    orchestrator: overrides.orchestrator ?? createOrchestrator(config),
    metrics: overrides.metrics ?? new PrometheusClient(config.prometheusUrl, config.upstreamTimeoutMs, config.metricQueryOverrides),
    logs: overrides.logs ?? new LokiClient(config.lokiUrl, config.lokiTenant, config.upstreamTimeoutMs),
    alerts: overrides.alerts ?? new AlertmanagerClient(config.alertmanagerUrl, config.upstreamTimeoutMs),
    pipelines: overrides.pipelines ?? createPipelineSource(config.ci, config.upstreamTimeoutMs),
    audit: overrides.audit ?? new AuditLog(),
    healthTargets: overrides.healthTargets ?? parseHealthTargets(config.healthTargets),
  };
}

export function createApp(config: Config, overrides: Partial<Services> = {}): App {
  const services = createServices(config, overrides);
  const router = new Router();
  for (const register of [cluster, deployments, servers, containers, pods, monitoring, logs, alerts, scaling, pipelines, backups, security, audit]) {
    register(router, services);
  }
  return {
    services,
    router,
    authenticator: new Authenticator(config.auth),
    mutationLimiter: new RateLimiter(config.auth.mutationRateLimit, config.auth.mutationRateWindowMs),
  };
}
