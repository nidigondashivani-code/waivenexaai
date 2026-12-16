import type { Config } from '../config.ts';
import { HttpError, notFound, notImplemented } from '../http/errors.ts';
import { request, requestJson } from './http-client.ts';
import type {
  ActionResult,
  ContainerSummary,
  CronJobSummary,
  DeploymentDetail,
  DeploymentSummary,
  EventSummary,
  JobSummary,
  LogOptions,
  Orchestrator,
  PodSummary,
  ScalingStatus,
  ServerSummary,
} from './orchestrator.ts';

/** Docker Engine API objects (only the fields read here). */
interface ContainerListItem {
  Id: string;
  Names: string[];
  Image: string;
  State: string;
  Status: string;
  Created: number;
  Labels: Record<string, string>;
}
interface ContainerInspect {
  Id: string;
  Name: string;
  Created: string;
  RestartCount: number;
  Config: { Image: string; Labels: Record<string, string> };
  State: { Status: string; Running: boolean; StartedAt: string; Health?: { Status: string; FailingStreak: number } };
  HostConfig?: { RestartPolicy?: { Name: string } };
}
interface Info {
  Name: string;
  OperatingSystem: string;
  Architecture: string;
  ServerVersion: string;
  NCPU: number;
  MemTotal: number;
  Containers: number;
  ContainersRunning: number;
  ContainersPaused: number;
  ContainersStopped: number;
}

const SERVICE_LABEL = 'com.docker.compose.service';
const PROJECT_LABEL = 'com.docker.compose.project';

const unsupported = (what: string) => notImplemented(`${what.toUpperCase()}_NOT_SUPPORTED`, `${what} is not available with ORCHESTRATOR=docker`);

/**
 * Docker Engine API, normally through a socket proxy (tcp://docker-socket-proxy:2375) that allows only the
 * calls enabled on it: read-only by default, so restarts/exec fail with 403 until the operator enables POST.
 * Compose services stand in for deployments.
 */
export class DockerOrchestrator implements Orchestrator {
  readonly kind = 'docker' as const;
  private readonly baseUrl: string;
  private readonly socketPath: string | undefined;
  private readonly project: string;
  private readonly timeoutMs: number;

  constructor(config: Config['docker'], timeoutMs: number) {
    if (config.host.startsWith('unix://')) {
      this.socketPath = config.host.slice('unix://'.length);
      this.baseUrl = 'http://docker';
    } else {
      this.socketPath = undefined;
      this.baseUrl = config.host.replace(/^tcp:\/\//, 'http://').replace(/\/+$/, '');
    }
    this.project = config.project;
    this.timeoutMs = timeoutMs;
  }

  private call<T>(method: string, path: string, body?: unknown): Promise<T> {
    return requestJson<T>({ upstream: 'docker', url: `${this.baseUrl}${path}`, method, body, socketPath: this.socketPath, timeoutMs: this.timeoutMs });
  }

  async ping() {
    try {
      const res = await request({ upstream: 'docker', url: `${this.baseUrl}/_ping`, socketPath: this.socketPath, timeoutMs: this.timeoutMs });
      return { ok: res.status === 200, detail: res.status === 200 ? 'docker engine reachable' : `docker ping HTTP ${res.status}` };
    } catch {
      return { ok: false, detail: 'DOCKER_UNREACHABLE' };
    }
  }

  private async containers(): Promise<ContainerListItem[]> {
    const labels = this.project ? [`${PROJECT_LABEL}=${this.project}`] : [PROJECT_LABEL];
    const filters = encodeURIComponent(JSON.stringify({ label: labels }));
    return this.call<ContainerListItem[]>('GET', `/containers/json?all=1&filters=${filters}`);
  }

  async listDeployments(): Promise<DeploymentSummary[]> {
    const byService = new Map<string, ContainerListItem[]>();
    for (const c of await this.containers()) {
      const service = c.Labels[SERVICE_LABEL];
      if (!service) continue;
      byService.set(service, [...(byService.get(service) ?? []), c]);
    }
    return [...byService.entries()]
      .map(([name, list]) => summarizeService(name, list))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  async getDeployment(name: string): Promise<DeploymentDetail> {
    const list = (await this.containers()).filter((c) => c.Labels[SERVICE_LABEL] === name);
    if (!list.length) throw notFound('DEPLOYMENT_NOT_FOUND', `No compose service named ${name}`);
    return { ...summarizeService(name, list), revisions: [], events: [] };
  }

  async restartDeployment(name: string): Promise<ActionResult> {
    const list = (await this.containers()).filter((c) => c.Labels[SERVICE_LABEL] === name);
    if (!list.length) throw notFound('DEPLOYMENT_NOT_FOUND', `No compose service named ${name}`);
    // One at a time: replicas behind the gateway keep serving while each restarts.
    for (const c of list) await this.call('POST', `/containers/${encodeURIComponent(c.Id)}/restart?t=30`);
    return { accepted: true, name, detail: `Restarted ${list.length} container(s)`, containers: list.length };
  }

  async scaleDeployment(): Promise<ActionResult> {
    throw unsupported('Scale');
  }

  async rollbackDeployment(): Promise<ActionResult> {
    throw notImplemented('ROLLBACK_NOT_SUPPORTED', 'Docker has no revision history: redeploy the previous image tag (scripts/deployment/compose.sh with IMAGE_TAG=<previous>)');
  }

  async listServers(): Promise<ServerSummary[]> {
    const info = await this.call<Info>('GET', '/info');
    return [
      {
        name: info.Name,
        ready: true,
        roles: ['docker-host'],
        os: info.OperatingSystem,
        architecture: info.Architecture,
        runtimeVersion: `docker://${info.ServerVersion}`,
        kubeletVersion: null,
        capacity: { cpu: String(info.NCPU), memory: String(info.MemTotal), pods: null },
        allocatable: { cpu: String(info.NCPU), memory: String(info.MemTotal), pods: null },
        usage: null,
        pressure: [],
        labels: {
          containers: String(info.Containers),
          running: String(info.ContainersRunning),
          paused: String(info.ContainersPaused),
          stopped: String(info.ContainersStopped),
        },
      },
    ];
  }

  async listContainers(): Promise<ContainerSummary[]> {
    return (await this.containers()).map(summarizeContainer).sort((a, b) => a.name.localeCompare(b.name));
  }

  async getContainer(id: string): Promise<ContainerSummary & { details: Record<string, unknown> }> {
    const c = await this.call<ContainerInspect>('GET', `/containers/${encodeURIComponent(id)}/json`);
    if (this.project && c.Config.Labels[PROJECT_LABEL] !== this.project) throw notFound('CONTAINER_NOT_FOUND', 'Container not found');
    const health = c.State.Health?.Status;
    return {
      id: c.Id.slice(0, 12),
      name: c.Name.replace(/^\//, ''),
      service: c.Config.Labels[SERVICE_LABEL] ?? null,
      pod: null,
      image: c.Config.Image,
      state: c.State.Status,
      health: health === 'healthy' || health === 'unhealthy' || health === 'starting' ? health : 'none',
      ready: c.State.Running && (!health || health === 'healthy'),
      restartCount: c.RestartCount,
      startedAt: c.State.StartedAt,
      // Deliberately no Config.Env: it can hold secrets.
      details: { created: c.Created, restartPolicy: c.HostConfig?.RestartPolicy?.Name ?? null, failingStreak: c.State.Health?.FailingStreak ?? 0 },
    };
  }

  async restartContainer(id: string): Promise<ActionResult> {
    const c = await this.getContainer(id);
    await this.call('POST', `/containers/${encodeURIComponent(id)}/restart?t=30`);
    return { accepted: true, name: c.name, detail: 'Container restarted' };
  }

  async listPods(): Promise<PodSummary[]> {
    throw unsupported('Pods');
  }
  async getPod(): Promise<PodSummary & { events: EventSummary[] }> {
    throw unsupported('Pods');
  }

  /** In Docker mode "pod logs" are container logs (name = container id or name). */
  async podLogs(name: string, options: LogOptions): Promise<string> {
    const query = new URLSearchParams({ stdout: '1', stderr: '1', timestamps: '1', tail: String(options.tailLines) });
    if (options.sinceSeconds) query.set('since', String(Math.floor(Date.now() / 1000) - options.sinceSeconds));
    const res = await request({
      upstream: 'docker',
      url: `${this.baseUrl}/containers/${encodeURIComponent(name)}/logs?${query}`,
      socketPath: this.socketPath,
      timeoutMs: this.timeoutMs,
      maxBytes: 4 * 1024 * 1024,
    });
    if (res.status === 404) throw notFound('CONTAINER_NOT_FOUND', 'Container not found');
    if (res.status !== 200) throw new HttpError(502, 'DOCKER_ERROR', `docker returned HTTP ${res.status}`);
    return demuxDockerStream(res.body);
  }

  async listScaling(): Promise<ScalingStatus[]> {
    return [];
  }
  async listJobs(): Promise<JobSummary[]> {
    return [];
  }
  async listCronJobs(): Promise<CronJobSummary[]> {
    return [];
  }
  async runJobFromCronJob(): Promise<ActionResult> {
    throw unsupported('Jobs');
  }

  /** Detached `docker exec` in the first running container of a compose service. */
  async execInService(service: string, command: string[]): Promise<ActionResult> {
    const target = (await this.containers()).find((c) => c.Labels[SERVICE_LABEL] === service && c.State === 'running');
    if (!target) throw new HttpError(503, 'SERVICE_NOT_RUNNING', `The ${service} service has no running container`);
    const exec = await this.call<{ Id: string }>('POST', `/containers/${encodeURIComponent(target.Id)}/exec`, {
      Cmd: command,
      AttachStdout: false,
      AttachStderr: false,
    });
    await this.call('POST', `/exec/${encodeURIComponent(exec.Id)}/start`, { Detach: true, Tty: false });
    return { accepted: true, name: service, detail: `Started ${command[0] ?? 'command'} in ${service}`, execId: exec.Id.slice(0, 12) };
  }
}

function healthOf(status: string): ContainerSummary['health'] {
  if (status.includes('(healthy)')) return 'healthy';
  if (status.includes('(unhealthy)')) return 'unhealthy';
  if (status.includes('(health: starting)')) return 'starting';
  return 'none';
}

function summarizeContainer(c: ContainerListItem): ContainerSummary {
  const health = healthOf(c.Status);
  return {
    id: c.Id.slice(0, 12),
    name: (c.Names[0] ?? c.Id).replace(/^\//, ''),
    service: c.Labels[SERVICE_LABEL] ?? null,
    pod: null,
    image: c.Image,
    state: c.State,
    health,
    ready: c.State === 'running' && (health === 'healthy' || health === 'none'),
    restartCount: 0,
    startedAt: new Date(c.Created * 1000).toISOString(),
  };
}

export function summarizeService(name: string, list: ContainerListItem[]): DeploymentSummary {
  const containers = list.map(summarizeContainer);
  const running = containers.filter((c) => c.state === 'running').length;
  const ready = containers.filter((c) => c.ready).length;
  const oneShot = list.every((c) => c.State === 'exited') && name !== 'backup';
  return {
    name,
    kind: 'ComposeService',
    component: list[0]?.Labels['com.wavenexa.component'] ?? null,
    tier: list[0]?.Labels['com.wavenexa.tier'] ?? null,
    desiredReplicas: list.length,
    readyReplicas: ready,
    availableReplicas: running,
    updatedReplicas: list.length,
    images: [...new Set(list.map((c) => c.Image))],
    revision: null,
    status: oneShot ? 'scaled-down' : ready === 0 ? 'unavailable' : ready < list.length ? 'degraded' : 'available',
    createdAt: containers.map((c) => c.startedAt ?? '').sort()[0] || null,
    conditions: [],
  };
}

/** Docker multiplexes stdout/stderr without a TTY: 8-byte frame headers (stream, 0, 0, 0, size uint32 BE). */
export function demuxDockerStream(buffer: Buffer): string {
  if (buffer.length < 8 || buffer[1] !== 0 || buffer[2] !== 0 || buffer[3] !== 0 || (buffer[0] ?? 9) > 2) return buffer.toString('utf8');
  const parts: Buffer[] = [];
  let offset = 0;
  while (offset + 8 <= buffer.length) {
    const size = buffer.readUInt32BE(offset + 4);
    parts.push(buffer.subarray(offset + 8, offset + 8 + size));
    offset += 8 + size;
  }
  return Buffer.concat(parts).toString('utf8');
}
