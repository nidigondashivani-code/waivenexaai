import { notImplemented, unavailable } from '../http/errors.ts';

/** Normalized views shared by the Kubernetes and Docker adapters, so API responses do not depend on the runtime. */

export interface DeploymentSummary {
  name: string;
  kind: 'Deployment' | 'StatefulSet' | 'ComposeService';
  component: string | null;
  tier: string | null;
  desiredReplicas: number;
  readyReplicas: number;
  availableReplicas: number;
  updatedReplicas: number;
  images: string[];
  revision: string | null;
  status: 'available' | 'progressing' | 'degraded' | 'unavailable' | 'scaled-down';
  createdAt: string | null;
  conditions: { type: string; status: string; reason?: string; message?: string }[];
}

export interface DeploymentDetail extends DeploymentSummary {
  revisions: { revision: string; images: string[]; createdAt: string | null; replicas: number }[];
  events: EventSummary[];
}

export interface EventSummary {
  type: string;
  reason: string;
  message: string;
  object: string;
  count: number;
  lastSeen: string | null;
}

export interface ServerSummary {
  name: string;
  ready: boolean;
  roles: string[];
  os: string | null;
  architecture: string | null;
  runtimeVersion: string | null;
  kubeletVersion: string | null;
  capacity: { cpu: string | null; memory: string | null; pods: string | null };
  allocatable: { cpu: string | null; memory: string | null; pods: string | null };
  usage: { cpu: string | null; memory: string | null } | null;
  pressure: string[];
  labels: Record<string, string>;
}

export interface ContainerSummary {
  id: string;
  name: string;
  service: string | null;
  pod: string | null;
  image: string;
  state: string;
  health: 'healthy' | 'unhealthy' | 'starting' | 'none';
  ready: boolean;
  restartCount: number;
  startedAt: string | null;
}

export interface PodSummary {
  name: string;
  app: string | null;
  phase: string;
  ready: boolean;
  readyContainers: number;
  totalContainers: number;
  restarts: number;
  node: string | null;
  ip: string | null;
  startedAt: string | null;
  containers: ContainerSummary[];
}

export interface ScalingStatus {
  name: string;
  kind: 'HorizontalPodAutoscaler' | 'ScaledObject';
  target: string;
  minReplicas: number | null;
  maxReplicas: number | null;
  currentReplicas: number | null;
  desiredReplicas: number | null;
  metrics: { type: string; name: string; current: string | null; target: string | null }[];
  conditions: { type: string; status: string; reason?: string }[];
}

export interface JobSummary {
  name: string;
  cronJob: string | null;
  labels: Record<string, string>;
  status: 'running' | 'succeeded' | 'failed' | 'pending';
  startedAt: string | null;
  finishedAt: string | null;
}

export interface CronJobSummary {
  name: string;
  schedule: string;
  suspended: boolean;
  labels: Record<string, string>;
  lastScheduleTime: string | null;
  lastSuccessfulTime: string | null;
}

export interface LogOptions {
  container?: string;
  tailLines: number;
  sinceSeconds?: number;
}

export interface ActionResult {
  accepted: boolean;
  name: string;
  detail: string;
  [key: string]: unknown;
}

/**
 * Runtime-specific operations. Methods a runtime cannot support throw 501 with a stable code, so clients can
 * feature-detect instead of guessing.
 */
export interface Orchestrator {
  readonly kind: 'kubernetes' | 'docker' | 'none';
  ping(): Promise<{ ok: boolean; detail: string }>;
  listDeployments(): Promise<DeploymentSummary[]>;
  getDeployment(name: string): Promise<DeploymentDetail>;
  restartDeployment(name: string): Promise<ActionResult>;
  scaleDeployment(name: string, replicas: number): Promise<ActionResult>;
  rollbackDeployment(name: string, revision?: number): Promise<ActionResult>;
  listServers(): Promise<ServerSummary[]>;
  listContainers(): Promise<ContainerSummary[]>;
  getContainer(id: string): Promise<ContainerSummary & { details: Record<string, unknown> }>;
  restartContainer(id: string): Promise<ActionResult>;
  listPods(selector?: string): Promise<PodSummary[]>;
  getPod(name: string): Promise<PodSummary & { events: EventSummary[] }>;
  podLogs(name: string, options: LogOptions): Promise<string>;
  listScaling(): Promise<ScalingStatus[]>;
  listJobs(selector?: string): Promise<JobSummary[]>;
  listCronJobs(selector?: string): Promise<CronJobSummary[]>;
  runJobFromCronJob(cronJob: string, env: Record<string, string>, labels: Record<string, string>): Promise<ActionResult>;
  /** Runs a command in the first running container of a compose service (Docker only). */
  execInService(service: string, command: string[]): Promise<ActionResult>;
}

const disabled = () => unavailable('ORCHESTRATOR_DISABLED', 'No orchestrator is configured (ORCHESTRATOR=none)');

/** ORCHESTRATOR=none: the API still serves metrics, logs, alerts and pipelines. */
export class NoOrchestrator implements Orchestrator {
  readonly kind = 'none' as const;
  async ping() {
    return { ok: true, detail: 'orchestrator disabled' };
  }
  async listDeployments(): Promise<DeploymentSummary[]> {
    throw disabled();
  }
  async getDeployment(_name: string): Promise<DeploymentDetail> {
    throw disabled();
  }
  async restartDeployment(_name: string): Promise<ActionResult> {
    throw disabled();
  }
  async scaleDeployment(_name: string, _replicas: number): Promise<ActionResult> {
    throw disabled();
  }
  async rollbackDeployment(_name: string, _revision?: number): Promise<ActionResult> {
    throw disabled();
  }
  async listServers(): Promise<ServerSummary[]> {
    throw disabled();
  }
  async listContainers(): Promise<ContainerSummary[]> {
    throw disabled();
  }
  async getContainer(_id: string): Promise<ContainerSummary & { details: Record<string, unknown> }> {
    throw disabled();
  }
  async restartContainer(_id: string): Promise<ActionResult> {
    throw disabled();
  }
  async listPods(_selector?: string): Promise<PodSummary[]> {
    throw disabled();
  }
  async getPod(_name: string): Promise<PodSummary & { events: EventSummary[] }> {
    throw disabled();
  }
  async podLogs(_name: string, _options: LogOptions): Promise<string> {
    throw disabled();
  }
  async listScaling(): Promise<ScalingStatus[]> {
    throw disabled();
  }
  async listJobs(_selector?: string): Promise<JobSummary[]> {
    throw disabled();
  }
  async listCronJobs(_selector?: string): Promise<CronJobSummary[]> {
    throw disabled();
  }
  async runJobFromCronJob(_cronJob: string, _env: Record<string, string>, _labels: Record<string, string>): Promise<ActionResult> {
    throw disabled();
  }
  async execInService(_service: string, _command: string[]): Promise<ActionResult> {
    throw notImplemented('EXEC_NOT_SUPPORTED', 'Running commands needs ORCHESTRATOR=docker');
  }
}
