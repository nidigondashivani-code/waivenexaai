import { readFileSync } from 'node:fs';
import type { Config } from '../config.ts';
import { HttpError, notFound, notImplemented } from '../http/errors.ts';
import { requestJson, requestText } from './http-client.ts';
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

/* Kubernetes object shapes: only the fields this adapter reads. */
interface Meta {
  name: string;
  namespace?: string;
  uid?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  creationTimestamp?: string;
  ownerReferences?: { kind: string; name: string; uid: string }[];
}
interface PodTemplate {
  metadata?: { labels?: Record<string, string>; annotations?: Record<string, string> };
  spec?: { containers?: { name: string; image: string; env?: { name: string; value?: string }[] }[] } & Record<string, unknown>;
}
interface Deployment {
  metadata: Meta;
  spec: { replicas?: number; selector: { matchLabels?: Record<string, string> }; template: PodTemplate; paused?: boolean };
  status?: {
    replicas?: number;
    readyReplicas?: number;
    availableReplicas?: number;
    updatedReplicas?: number;
    conditions?: { type: string; status: string; reason?: string; message?: string }[];
  };
}
interface ReplicaSet {
  metadata: Meta;
  spec: { replicas?: number; template: PodTemplate };
}
interface ContainerStatus {
  name: string;
  image: string;
  containerID?: string;
  ready: boolean;
  restartCount: number;
  started?: boolean;
  state?: { running?: { startedAt?: string }; waiting?: { reason?: string }; terminated?: { reason?: string } };
}
interface Pod {
  metadata: Meta;
  spec: { nodeName?: string; containers: { name: string; image: string }[] };
  status: { phase?: string; podIP?: string; startTime?: string; containerStatuses?: ContainerStatus[] };
}
interface Node {
  metadata: Meta;
  status: {
    capacity?: Record<string, string>;
    allocatable?: Record<string, string>;
    conditions?: { type: string; status: string }[];
    nodeInfo?: { osImage?: string; architecture?: string; containerRuntimeVersion?: string; kubeletVersion?: string };
  };
}
interface Event {
  type?: string;
  reason?: string;
  message?: string;
  count?: number;
  lastTimestamp?: string;
  eventTime?: string;
  involvedObject?: { kind?: string; name?: string };
}
interface Hpa {
  metadata: Meta;
  spec: { scaleTargetRef: { kind: string; name: string }; minReplicas?: number; maxReplicas: number; metrics?: HpaMetric[] };
  status?: { currentReplicas?: number; desiredReplicas?: number; currentMetrics?: HpaMetric[]; conditions?: { type: string; status: string; reason?: string }[] };
}
interface HpaMetric {
  type: string;
  resource?: { name: string; target?: MetricTarget; current?: MetricTarget };
  pods?: { metric: { name: string }; target?: MetricTarget; current?: MetricTarget };
  object?: { metric: { name: string }; target?: MetricTarget; current?: MetricTarget };
  external?: { metric: { name: string }; target?: MetricTarget; current?: MetricTarget };
  containerResource?: { name: string; target?: MetricTarget; current?: MetricTarget };
}
interface MetricTarget {
  type?: string;
  averageUtilization?: number;
  averageValue?: string;
  value?: string;
}
interface ScaledObject {
  metadata: Meta;
  spec: { scaleTargetRef: { name: string; kind?: string }; minReplicaCount?: number; maxReplicaCount?: number; triggers?: { type: string; name?: string; metadata?: Record<string, string> }[] };
  status?: { conditions?: { type: string; status: string; reason?: string }[]; hpaName?: string };
}
interface Job {
  metadata: Meta;
  spec: Record<string, unknown>;
  status?: { active?: number; succeeded?: number; failed?: number; startTime?: string; completionTime?: string; conditions?: { type: string; status: string }[] };
}
interface CronJob {
  metadata: Meta;
  spec: { schedule: string; suspend?: boolean; jobTemplate: { metadata?: { labels?: Record<string, string> }; spec: { template: PodTemplate } & Record<string, unknown> } };
  status?: { lastScheduleTime?: string; lastSuccessfulTime?: string };
}
interface List<T> {
  items: T[];
}

const REVISION = 'deployment.kubernetes.io/revision';

export class KubernetesOrchestrator implements Orchestrator {
  readonly kind = 'kubernetes' as const;
  private readonly config: Config['kubernetes'];
  private readonly timeoutMs: number;
  private readonly namespace: string;
  private ca: Buffer | undefined;
  private token: { value: string; readAt: number } | undefined;

  constructor(config: Config['kubernetes'], timeoutMs: number) {
    this.config = config;
    this.timeoutMs = timeoutMs;
    this.namespace = config.namespace || readOptional(config.namespacePath)?.trim() || 'default';
    const ca = readOptional(config.caPath);
    this.ca = ca ? Buffer.from(ca) : undefined;
  }

  /** Projected service-account tokens rotate: re-read the file every minute. */
  private bearer(): string {
    const now = Date.now();
    if (!this.token || now - this.token.readAt > 60_000) {
      const value = readOptional(this.config.tokenPath)?.trim() ?? '';
      this.token = { value, readAt: now };
    }
    return this.token.value;
  }

  private call<T>(method: string, path: string, body?: unknown, contentType?: string): Promise<T> {
    const token = this.bearer();
    return requestJson<T>({
      upstream: 'kubernetes',
      url: `${this.config.apiUrl}${path}`,
      method,
      body,
      contentType,
      headers: token ? { authorization: `Bearer ${token}` } : {},
      ca: this.ca,
      timeoutMs: this.timeoutMs,
    });
  }

  private ns(path: string, group = 'api/v1'): string {
    return `/${group.startsWith('api/') ? group : `apis/${group}`}/namespaces/${encodeURIComponent(this.namespace)}/${path}`;
  }

  async ping() {
    try {
      await this.call('GET', this.ns('deployments?limit=1', 'apps/v1'));
      return { ok: true, detail: `kubernetes namespace ${this.namespace}` };
    } catch (err) {
      return { ok: false, detail: err instanceof HttpError ? err.code : 'KUBERNETES_UNREACHABLE' };
    }
  }

  async listDeployments(): Promise<DeploymentSummary[]> {
    const [deployments, statefulSets] = await Promise.all([
      this.call<List<Deployment>>('GET', this.ns('deployments', 'apps/v1')),
      this.call<List<Deployment>>('GET', this.ns('statefulsets', 'apps/v1')).catch(() => ({ items: [] as Deployment[] })),
    ]);
    return [...deployments.items.map((d) => summarizeDeployment(d, 'Deployment')), ...statefulSets.items.map((s) => summarizeDeployment(s, 'StatefulSet'))].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }

  private getRaw(name: string): Promise<Deployment> {
    return this.call<Deployment>('GET', this.ns(`deployments/${encodeURIComponent(name)}`, 'apps/v1'));
  }

  private async replicaSetsOf(deployment: Deployment): Promise<ReplicaSet[]> {
    const selector = labelSelector(deployment.spec.selector.matchLabels ?? {});
    const sets = await this.call<List<ReplicaSet>>('GET', this.ns(`replicasets?labelSelector=${encodeURIComponent(selector)}`, 'apps/v1'));
    return sets.items
      .filter((rs) => rs.metadata.ownerReferences?.some((o) => o.kind === 'Deployment' && o.uid === deployment.metadata.uid))
      .sort((a, b) => revisionOf(b.metadata) - revisionOf(a.metadata));
  }

  async getDeployment(name: string): Promise<DeploymentDetail> {
    const deployment = await this.getRaw(name);
    const [sets, events] = await Promise.all([this.replicaSetsOf(deployment), this.events(`involvedObject.name=${name}`)]);
    return {
      ...summarizeDeployment(deployment, 'Deployment'),
      revisions: sets.map((rs) => ({
        revision: rs.metadata.annotations?.[REVISION] ?? '0',
        images: (rs.spec.template.spec?.containers ?? []).map((c) => c.image),
        createdAt: rs.metadata.creationTimestamp ?? null,
        replicas: rs.spec.replicas ?? 0,
      })),
      events,
    };
  }

  async restartDeployment(name: string): Promise<ActionResult> {
    const restartedAt = new Date().toISOString();
    await this.call(
      'PATCH',
      this.ns(`deployments/${encodeURIComponent(name)}`, 'apps/v1'),
      { spec: { template: { metadata: { annotations: { 'kubectl.kubernetes.io/restartedAt': restartedAt } } } } },
      'application/strategic-merge-patch+json',
    );
    return { accepted: true, name, detail: 'Rolling restart started', restartedAt };
  }

  async scaleDeployment(name: string, replicas: number): Promise<ActionResult> {
    await this.call('PATCH', this.ns(`deployments/${encodeURIComponent(name)}/scale`, 'apps/v1'), { spec: { replicas } }, 'application/merge-patch+json');
    const hpas = await this.listScaling().catch(() => []);
    const managed = hpas.find((h) => h.target === name);
    return {
      accepted: true,
      name,
      replicas,
      detail: managed ? `Scaled; note ${managed.kind} ${managed.name} manages this deployment and may change the replica count` : 'Scaled',
    };
  }

  /** Same as `kubectl rollout undo`: copy the pod template of an earlier ReplicaSet into the Deployment. */
  async rollbackDeployment(name: string, revision?: number): Promise<ActionResult> {
    const deployment = await this.getRaw(name);
    const current = revisionOf(deployment.metadata);
    const sets = await this.replicaSetsOf(deployment);
    const target =
      revision === undefined ? sets.find((rs) => revisionOf(rs.metadata) < current) : sets.find((rs) => revisionOf(rs.metadata) === revision);
    if (!target) {
      throw revision === undefined
        ? new HttpError(409, 'NO_PREVIOUS_REVISION', 'There is no earlier revision to roll back to')
        : notFound('REVISION_NOT_FOUND', `Revision ${revision} is not in the deployment history`);
    }
    if (revisionOf(target.metadata) === current) throw new HttpError(409, 'ALREADY_AT_REVISION', 'The deployment already runs this revision');

    const template = structuredClone(target.spec.template);
    if (template.metadata?.labels) delete template.metadata.labels['pod-template-hash'];
    await this.call(
      'PATCH',
      this.ns(`deployments/${encodeURIComponent(name)}`, 'apps/v1'),
      [{ op: 'replace', path: '/spec/template', value: template }],
      'application/json-patch+json',
    );
    return {
      accepted: true,
      name,
      fromRevision: current,
      toRevision: revisionOf(target.metadata),
      images: (template.spec?.containers ?? []).map((c) => c.image),
      detail: 'Rollback started',
    };
  }

  async listServers(): Promise<ServerSummary[]> {
    const [nodes, usage] = await Promise.all([
      this.call<List<Node>>('GET', '/api/v1/nodes'),
      this.call<List<{ metadata: Meta; usage: { cpu: string; memory: string } }>>('GET', '/apis/metrics.k8s.io/v1beta1/nodes').catch(() => ({ items: [] })),
    ]);
    const usageByNode = new Map(usage.items.map((u) => [u.metadata.name, u.usage]));
    return nodes.items.map((node) => {
      const labels = node.metadata.labels ?? {};
      const conditions = node.status.conditions ?? [];
      const u = usageByNode.get(node.metadata.name);
      return {
        name: node.metadata.name,
        ready: conditions.some((c) => c.type === 'Ready' && c.status === 'True'),
        roles: Object.keys(labels)
          .filter((l) => l.startsWith('node-role.kubernetes.io/'))
          .map((l) => l.slice('node-role.kubernetes.io/'.length) || 'worker'),
        os: node.status.nodeInfo?.osImage ?? null,
        architecture: node.status.nodeInfo?.architecture ?? null,
        runtimeVersion: node.status.nodeInfo?.containerRuntimeVersion ?? null,
        kubeletVersion: node.status.nodeInfo?.kubeletVersion ?? null,
        capacity: resources(node.status.capacity),
        allocatable: resources(node.status.allocatable),
        usage: u ? { cpu: u.cpu, memory: u.memory } : null,
        pressure: conditions.filter((c) => c.type !== 'Ready' && c.status === 'True').map((c) => c.type),
        labels,
      };
    });
  }

  async listContainers(): Promise<ContainerSummary[]> {
    return (await this.listPods()).flatMap((pod) => pod.containers);
  }

  /** In Kubernetes a container id is `<pod>` or `<pod>:<container>`. */
  async getContainer(id: string): Promise<ContainerSummary & { details: Record<string, unknown> }> {
    const [podName, containerName] = id.split(':');
    const pod = await this.getPod(podName as string);
    const container = containerName ? pod.containers.find((c) => c.name === containerName) : pod.containers[0];
    if (!container) throw notFound('CONTAINER_NOT_FOUND', 'Container not found in this pod');
    return { ...container, details: { pod: pod.name, node: pod.node, phase: pod.phase, ip: pod.ip } };
  }

  /** Kubernetes cannot restart one container in place: delete the pod and let its controller replace it. */
  async restartContainer(id: string): Promise<ActionResult> {
    const podName = id.split(':')[0] as string;
    const pod = await this.call<Pod>('GET', this.ns(`pods/${encodeURIComponent(podName)}`));
    if (!pod.metadata.ownerReferences?.length) {
      throw new HttpError(409, 'UNMANAGED_POD', 'This pod has no controller; deleting it would not bring it back');
    }
    await this.call('DELETE', this.ns(`pods/${encodeURIComponent(podName)}`), { kind: 'DeleteOptions', apiVersion: 'v1', gracePeriodSeconds: 30 });
    return { accepted: true, name: podName, detail: 'Pod deleted; its controller schedules a replacement' };
  }

  async listPods(selector?: string): Promise<PodSummary[]> {
    const query = selector ? `?labelSelector=${encodeURIComponent(selector)}` : '';
    const pods = await this.call<List<Pod>>('GET', this.ns(`pods${query}`));
    return pods.items.map(summarizePod).sort((a, b) => a.name.localeCompare(b.name));
  }

  async getPod(name: string): Promise<PodSummary & { events: EventSummary[] }> {
    const [pod, events] = await Promise.all([this.call<Pod>('GET', this.ns(`pods/${encodeURIComponent(name)}`)), this.events(`involvedObject.name=${name}`)]);
    return { ...summarizePod(pod), events };
  }

  async podLogs(name: string, options: LogOptions): Promise<string> {
    const query = new URLSearchParams({ tailLines: String(options.tailLines), timestamps: 'true' });
    if (options.container) query.set('container', options.container);
    if (options.sinceSeconds) query.set('sinceSeconds', String(options.sinceSeconds));
    const token = this.bearer();
    return requestText({
      upstream: 'kubernetes',
      url: `${this.config.apiUrl}${this.ns(`pods/${encodeURIComponent(name)}/log`)}?${query}`,
      headers: { accept: 'text/plain', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      ca: this.ca,
      timeoutMs: this.timeoutMs,
      maxBytes: 4 * 1024 * 1024,
    });
  }

  async listScaling(): Promise<ScalingStatus[]> {
    const [hpas, scaled] = await Promise.all([
      this.call<List<Hpa>>('GET', this.ns('horizontalpodautoscalers', 'autoscaling/v2')),
      // KEDA is optional: no CRD → no ScaledObjects.
      this.call<List<ScaledObject>>('GET', this.ns('scaledobjects', 'keda.sh/v1alpha1')).catch(() => ({ items: [] as ScaledObject[] })),
    ]);
    const kedaHpas = new Set(scaled.items.map((s) => s.status?.hpaName ?? `keda-hpa-${s.metadata.name}`));
    return [
      ...hpas.items.map(
        (h): ScalingStatus => ({
          name: h.metadata.name,
          kind: 'HorizontalPodAutoscaler',
          target: h.spec.scaleTargetRef.name,
          minReplicas: h.spec.minReplicas ?? 1,
          maxReplicas: h.spec.maxReplicas,
          currentReplicas: h.status?.currentReplicas ?? null,
          desiredReplicas: h.status?.desiredReplicas ?? null,
          metrics: (h.spec.metrics ?? []).map((m, i) => describeMetric(m, h.status?.currentMetrics?.[i])),
          conditions: h.status?.conditions ?? [],
        }),
      ),
      ...scaled.items.map(
        (s): ScalingStatus => {
          const hpa = hpas.items.find((h) => h.metadata.name === (s.status?.hpaName ?? `keda-hpa-${s.metadata.name}`));
          return {
            name: s.metadata.name,
            kind: 'ScaledObject',
            target: s.spec.scaleTargetRef.name,
            minReplicas: s.spec.minReplicaCount ?? 0,
            maxReplicas: s.spec.maxReplicaCount ?? 100,
            currentReplicas: hpa?.status?.currentReplicas ?? null,
            desiredReplicas: hpa?.status?.desiredReplicas ?? null,
            metrics: (s.spec.triggers ?? []).map((t) => ({ type: t.type, name: t.name ?? t.metadata?.metricName ?? t.type, current: null, target: t.metadata?.threshold ?? t.metadata?.value ?? null })),
            conditions: s.status?.conditions ?? [],
          };
        },
      ),
    ].filter((s) => !(s.kind === 'HorizontalPodAutoscaler' && kedaHpas.has(s.name)));
  }

  async listJobs(selector?: string): Promise<JobSummary[]> {
    const query = selector ? `?labelSelector=${encodeURIComponent(selector)}` : '';
    const jobs = await this.call<List<Job>>('GET', this.ns(`jobs${query}`, 'batch/v1'));
    return jobs.items
      .map((job): JobSummary => {
        const s = job.status ?? {};
        const failed = s.conditions?.some((c) => c.type === 'Failed' && c.status === 'True');
        return {
          name: job.metadata.name,
          cronJob: job.metadata.ownerReferences?.find((o) => o.kind === 'CronJob')?.name ?? job.metadata.labels?.['wavenexa.ai/cronjob'] ?? null,
          labels: job.metadata.labels ?? {},
          status: failed ? 'failed' : (s.succeeded ?? 0) > 0 ? 'succeeded' : (s.active ?? 0) > 0 ? 'running' : 'pending',
          startedAt: s.startTime ?? job.metadata.creationTimestamp ?? null,
          finishedAt: s.completionTime ?? null,
        };
      })
      .sort((a, b) => (b.startedAt ?? '').localeCompare(a.startedAt ?? ''));
  }

  async listCronJobs(selector?: string): Promise<CronJobSummary[]> {
    const query = selector ? `?labelSelector=${encodeURIComponent(selector)}` : '';
    const cronJobs = await this.call<List<CronJob>>('GET', this.ns(`cronjobs${query}`, 'batch/v1'));
    return cronJobs.items.map((c) => ({
      name: c.metadata.name,
      schedule: c.spec.schedule,
      suspended: c.spec.suspend ?? false,
      labels: c.metadata.labels ?? {},
      lastScheduleTime: c.status?.lastScheduleTime ?? null,
      lastSuccessfulTime: c.status?.lastSuccessfulTime ?? null,
    }));
  }

  /** Same as `kubectl create job --from=cronjob/<name>`, plus extra env on every container (restore target/id). */
  async runJobFromCronJob(cronJobName: string, env: Record<string, string>, labels: Record<string, string>): Promise<ActionResult> {
    const cronJob = await this.call<CronJob>('GET', this.ns(`cronjobs/${encodeURIComponent(cronJobName)}`, 'batch/v1'));
    const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const name = `${cronJobName.slice(0, 63 - suffix.length - 3)}-m-${suffix}`.replace(/[^a-z0-9-]/g, '-');
    const spec = structuredClone(cronJob.spec.jobTemplate.spec);
    const extraEnv = Object.entries(env).map(([k, v]) => ({ name: k, value: v }));
    for (const container of spec.template.spec?.containers ?? []) {
      container.env = [...(container.env ?? []).filter((e) => !(e.name in env)), ...extraEnv];
    }
    await this.call('POST', this.ns('jobs', 'batch/v1'), {
      apiVersion: 'batch/v1',
      kind: 'Job',
      metadata: {
        name,
        labels: { ...(cronJob.spec.jobTemplate.metadata?.labels ?? {}), ...labels, 'wavenexa.ai/cronjob': cronJobName, 'wavenexa.ai/trigger': 'manual' },
        annotations: { 'cronjob.kubernetes.io/instantiate': 'manual' },
        ownerReferences: [{ apiVersion: 'batch/v1', kind: 'CronJob', name: cronJobName, uid: cronJob.metadata.uid, controller: true }],
      },
      spec,
    });
    return { accepted: true, name, detail: `Job created from cronjob/${cronJobName}` };
  }

  async execInService(): Promise<ActionResult> {
    throw notImplemented('EXEC_NOT_SUPPORTED', 'Kubernetes runs backups as Jobs, not exec');
  }

  private async events(fieldSelector: string): Promise<EventSummary[]> {
    const events = await this.call<List<Event>>('GET', this.ns(`events?fieldSelector=${encodeURIComponent(fieldSelector)}`)).catch(() => ({ items: [] as Event[] }));
    return events.items
      .map((e) => ({
        type: e.type ?? 'Normal',
        reason: e.reason ?? '',
        message: e.message ?? '',
        object: `${e.involvedObject?.kind ?? ''}/${e.involvedObject?.name ?? ''}`,
        count: e.count ?? 1,
        lastSeen: e.lastTimestamp ?? e.eventTime ?? null,
      }))
      .sort((a, b) => (b.lastSeen ?? '').localeCompare(a.lastSeen ?? ''))
      .slice(0, 50);
  }
}

function readOptional(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

function revisionOf(meta: Meta): number {
  return Number(meta.annotations?.[REVISION] ?? 0) || 0;
}

function labelSelector(labels: Record<string, string>): string {
  return Object.entries(labels)
    .map(([k, v]) => `${k}=${v}`)
    .join(',');
}

function resources(r: Record<string, string> | undefined) {
  return { cpu: r?.cpu ?? null, memory: r?.memory ?? null, pods: r?.pods ?? null };
}

export function summarizeDeployment(d: Deployment, kind: 'Deployment' | 'StatefulSet'): DeploymentSummary {
  const desired = d.spec.replicas ?? 1;
  const s = d.status ?? {};
  const ready = s.readyReplicas ?? 0;
  const available = s.availableReplicas ?? ready;
  const updated = s.updatedReplicas ?? 0;
  const conditions = s.conditions ?? [];
  const progressing = conditions.find((c) => c.type === 'Progressing');
  const status: DeploymentSummary['status'] =
    desired === 0
      ? 'scaled-down'
      : available === 0
        ? 'unavailable'
        : updated < desired || (progressing?.status === 'True' && progressing.reason === 'ReplicaSetUpdated')
          ? 'progressing'
          : available < desired
            ? 'degraded'
            : 'available';
  const labels = d.metadata.labels ?? {};
  return {
    name: d.metadata.name,
    kind,
    component: labels['app.kubernetes.io/component'] ?? null,
    tier: labels['wavenexa.ai/tier'] ?? null,
    desiredReplicas: desired,
    readyReplicas: ready,
    availableReplicas: available,
    updatedReplicas: updated,
    images: (d.spec.template.spec?.containers ?? []).map((c) => c.image),
    revision: d.metadata.annotations?.[REVISION] ?? null,
    status,
    createdAt: d.metadata.creationTimestamp ?? null,
    conditions,
  };
}

export function summarizePod(pod: Pod): PodSummary {
  const statuses = pod.status.containerStatuses ?? [];
  const containers: ContainerSummary[] = pod.spec.containers.map((c) => {
    const st = statuses.find((s) => s.name === c.name);
    const state = st?.state?.running ? 'running' : st?.state?.waiting ? (st.state.waiting.reason ?? 'waiting') : st?.state?.terminated ? (st.state.terminated.reason ?? 'terminated') : 'unknown';
    return {
      id: `${pod.metadata.name}:${c.name}`,
      name: c.name,
      service: pod.metadata.labels?.['app.kubernetes.io/name'] ?? null,
      pod: pod.metadata.name,
      image: c.image,
      state,
      health: !st ? 'none' : st.ready ? 'healthy' : st.state?.running ? 'starting' : 'unhealthy',
      ready: st?.ready ?? false,
      restartCount: st?.restartCount ?? 0,
      startedAt: st?.state?.running?.startedAt ?? null,
    };
  });
  return {
    name: pod.metadata.name,
    app: pod.metadata.labels?.['app.kubernetes.io/name'] ?? null,
    phase: pod.status.phase ?? 'Unknown',
    ready: containers.length > 0 && containers.every((c) => c.ready),
    readyContainers: containers.filter((c) => c.ready).length,
    totalContainers: containers.length,
    restarts: containers.reduce((n, c) => n + c.restartCount, 0),
    node: pod.spec.nodeName ?? null,
    ip: pod.status.podIP ?? null,
    startedAt: pod.status.startTime ?? null,
    containers,
  };
}

function describeMetric(spec: HpaMetric, current: HpaMetric | undefined) {
  const detail = spec.resource ?? spec.containerResource;
  const named = spec.pods ?? spec.object ?? spec.external;
  const name = detail?.name ?? named?.metric.name ?? spec.type;
  const fmt = (t: MetricTarget | undefined) =>
    t ? (t.averageUtilization !== undefined ? `${t.averageUtilization}%` : (t.averageValue ?? t.value ?? null)) : null;
  const cur = current?.resource ?? current?.containerResource ?? current?.pods ?? current?.object ?? current?.external;
  return { type: spec.type, name, current: fmt(cur?.current), target: fmt(detail?.target ?? named?.target) };
}
