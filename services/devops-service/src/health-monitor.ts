import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { ConfigError, loadConfig } from './config.ts';
import type { Config } from './config.ts';
import { parseHealthTargets, probeAll } from './health/targets.ts';
import type { HealthTarget, ProbeResult } from './health/targets.ts';
import { configureLogger, log } from './log.ts';
import { DockerOrchestrator } from './providers/docker.ts';
import type { ContainerSummary } from './providers/orchestrator.ts';

/**
 * Health monitor: probes every platform endpoint on an interval and exposes the results to Prometheus
 * (wavenexa_service_up, wavenexa_service_probe_duration_seconds), so alerts fire on any unhealthy service.
 *
 * AUTOHEAL=true (Docker only; Kubernetes restarts failing pods through liveness probes): restarts a container
 * that Docker reports unhealthy AUTOHEAL_THRESHOLD checks in a row. Needs POST enabled on the socket proxy.
 */

export interface MonitorState {
  results: ProbeResult[];
  lastRunAt: string | null;
  runs: number;
}

export function renderMetrics(state: MonitorState, environment: string): string {
  const env = environment.replace(/"/g, '');
  const lines = [
    '# HELP wavenexa_service_up Whether the last probe of the service succeeded (1) or not (0).',
    '# TYPE wavenexa_service_up gauge',
    ...state.results.map((r) => `wavenexa_service_up{service="${r.name}",environment="${env}"} ${r.status === 'up' ? 1 : 0}`),
    '# HELP wavenexa_service_probe_duration_seconds Duration of the last probe.',
    '# TYPE wavenexa_service_probe_duration_seconds gauge',
    ...state.results.map((r) => `wavenexa_service_probe_duration_seconds{service="${r.name}",environment="${env}"} ${(r.latencyMs / 1000).toFixed(3)}`),
    '# HELP wavenexa_health_monitor_runs_total Probe rounds completed.',
    '# TYPE wavenexa_health_monitor_runs_total counter',
    `wavenexa_health_monitor_runs_total ${state.runs}`,
  ];
  return `${lines.join('\n')}\n`;
}

export class Autohealer {
  private readonly streaks = new Map<string, number>();
  private readonly docker: Pick<DockerOrchestrator, 'listContainers' | 'restartContainer'>;
  private readonly threshold: number;
  private readonly exclude: Set<string>;

  constructor(docker: Pick<DockerOrchestrator, 'listContainers' | 'restartContainer'>, threshold: number, exclude: string[] = []) {
    this.docker = docker;
    this.threshold = threshold;
    this.exclude = new Set(exclude);
  }

  /** Returns the containers restarted this round. */
  async run(): Promise<string[]> {
    const containers: ContainerSummary[] = await this.docker.listContainers();
    const restarted: string[] = [];
    const seen = new Set<string>();
    for (const c of containers) {
      seen.add(c.id);
      if (c.service && this.exclude.has(c.service)) continue;
      if (c.health !== 'unhealthy') {
        this.streaks.delete(c.id);
        continue;
      }
      const streak = (this.streaks.get(c.id) ?? 0) + 1;
      this.streaks.set(c.id, streak);
      if (streak < this.threshold) continue;
      try {
        await this.docker.restartContainer(c.id);
        restarted.push(c.name);
        log('warn', 'autoheal_restart', { container: c.name, service: c.service, streak });
      } catch (err) {
        log('error', 'autoheal_failed', { container: c.name, error: err instanceof Error ? err.message : String(err) });
      }
      this.streaks.delete(c.id);
    }
    for (const id of this.streaks.keys()) if (!seen.has(id)) this.streaks.delete(id);
    return restarted;
  }
}

function start(): void {
  let config: Config;
  let targets: HealthTarget[];
  try {
    config = loadConfig({ ...process.env, PORT: process.env.HEALTH_MONITOR_PORT ?? '4310' }, { requireAuth: false });
    targets = parseHealthTargets(config.healthTargets);
  } catch (err) {
    process.stderr.write(`${JSON.stringify({ level: 'error', time: new Date().toISOString(), msg: 'invalid_configuration', error: err instanceof ConfigError ? err.message : String(err) })}\n`);
    process.exit(1);
  }
  configureLogger(config.logLevel, { service: process.env.SERVICE_NAME ?? 'health-monitor', environment: config.appEnv });

  const intervalSeconds = Math.max(5, Number(process.env.HEALTH_INTERVAL_SECONDS ?? 15) || 15);
  const autoheal = process.env.AUTOHEAL === 'true';
  const threshold = Math.max(1, Number(process.env.AUTOHEAL_THRESHOLD ?? 3) || 3);
  const healer =
    autoheal && config.orchestrator === 'docker'
      ? new Autohealer(new DockerOrchestrator(config.docker, config.upstreamTimeoutMs), threshold, (process.env.AUTOHEAL_EXCLUDE ?? 'postgres,redis').split(',').map((s) => s.trim()).filter(Boolean))
      : null;
  if (autoheal && !healer) log('warn', 'autoheal_ignored', { detail: 'AUTOHEAL needs ORCHESTRATOR=docker; Kubernetes uses liveness probes' });

  const state: MonitorState = { results: [], lastRunAt: null, runs: 0 };
  let running = false;
  const previous = new Map<string, string>();

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      state.results = await probeAll(targets, config.healthTimeoutMs);
      state.lastRunAt = new Date().toISOString();
      state.runs += 1;
      for (const r of state.results) {
        // Log transitions only, not every probe.
        if (previous.get(r.name) !== r.status) log(r.status === 'up' ? 'info' : 'warn', 'service_health_changed', { target: r.name, status: r.status, error: r.error, latencyMs: r.latencyMs });
        previous.set(r.name, r.status);
      }
      if (healer) await healer.run();
    } catch (err) {
      log('error', 'probe_round_failed', { error: err instanceof Error ? err.message : String(err) });
    } finally {
      running = false;
    }
  };

  const server = createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    const json = (status: number, payload: unknown) => {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(payload));
    };
    if (req.method !== 'GET') return json(405, { error: { code: 'METHOD_NOT_ALLOWED', message: 'GET only' } });
    if (path === '/livez' || path === '/healthz') return json(200, { status: 'ok' });
    if (path === '/readyz') return json(state.lastRunAt ? 200 : 503, { status: state.lastRunAt ? 'ready' : 'starting' });
    if (path === '/metrics') {
      res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' });
      return res.end(renderMetrics(state, config.appEnv));
    }
    if (path === '/status') {
      const down = state.results.filter((r) => r.status === 'down').map((r) => r.name);
      return json(200, { data: { status: down.length === 0 ? 'healthy' : down.length === state.results.length ? 'unhealthy' : 'degraded', down, lastRunAt: state.lastRunAt, results: state.results } });
    }
    return json(404, { error: { code: 'NOT_FOUND', message: 'Unknown endpoint' } });
  });

  server.listen(config.port, config.host, () => {
    log('info', 'started', { port: config.port, targets: targets.map((t) => t.name), intervalSeconds, autoheal: Boolean(healer) });
    void tick();
  });
  const timer = setInterval(() => void tick(), intervalSeconds * 1000);

  const shutdown = () => {
    clearInterval(timer);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) start();
