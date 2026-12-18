import { badRequest, unavailable } from '../http/errors.ts';
import { requestJson } from './http-client.ts';

/**
 * Named PromQL presets. Clients pick a preset; they never send PromQL, so the API cannot be used to run
 * arbitrary queries. Each default can be replaced with METRIC_QUERY_<PRESET> (e.g. METRIC_QUERY_LATENCY_P95).
 *
 * The `wavenexa:*` series are recording rules computed from the services' JSON logs and gateway access logs
 * (infrastructure/monitoring: Loki ruler → Prometheus remote write), so no application code exports metrics.
 */
export const METRIC_PRESETS: Record<string, { description: string; unit: string; query: string }> = {
  cpu: {
    description: 'Host CPU utilisation per server',
    unit: 'percent',
    query: '100 * (1 - avg by (instance) (rate(node_cpu_seconds_total{mode="idle"}[5m])))',
  },
  memory: {
    description: 'Host memory utilisation per server',
    unit: 'percent',
    query: '100 * (1 - node_memory_MemAvailable_bytes / node_memory_MemTotal_bytes)',
  },
  disk: {
    description: 'Filesystem utilisation per server and mount',
    unit: 'percent',
    query: '100 * (1 - node_filesystem_avail_bytes{fstype!~"tmpfs|overlay|squashfs"} / node_filesystem_size_bytes{fstype!~"tmpfs|overlay|squashfs"})',
  },
  container_cpu: {
    description: 'CPU cores used per container',
    unit: 'cores',
    query: 'sum by (namespace, pod, container, name) (rate(container_cpu_usage_seconds_total{image!=""}[5m]))',
  },
  container_memory: {
    description: 'Working-set memory per container',
    unit: 'bytes',
    query: 'sum by (namespace, pod, container, name) (container_memory_working_set_bytes{image!=""})',
  },
  request_rate: {
    description: 'HTTP requests per second per gateway route',
    unit: 'requests/s',
    query: 'sum by (route) (wavenexa:requests:rate5m)',
  },
  error_rate: {
    description: 'Share of HTTP responses with status >= 500 per gateway route',
    unit: 'ratio',
    query: 'sum by (route) (wavenexa:errors:rate5m) / clamp_min(sum by (route) (wavenexa:requests:rate5m), 1e-9)',
  },
  latency_p95: {
    description: '95th percentile response time per route',
    unit: 'seconds',
    query: 'max by (route) (wavenexa:gateway_request_duration_seconds:p95_5m)',
  },
  ai_requests: {
    description: 'AI agent replies per second',
    unit: 'requests/s',
    query: 'sum(wavenexa:ai_requests:rate5m)',
  },
  voice_requests: {
    description: 'Voice platform requests per second',
    unit: 'requests/s',
    query: 'sum(wavenexa:voice_requests:rate5m)',
  },
  whatsapp_requests: {
    description: 'WhatsApp requests per second',
    unit: 'requests/s',
    query: 'sum(wavenexa:whatsapp_requests:rate5m)',
  },
  model_requests: {
    description: 'LLM inference requests per second per model endpoint (ai-gateway)',
    unit: 'requests/s',
    query: 'sum by (route) (wavenexa:model_requests:rate5m)',
  },
  queue_depth: {
    description: 'Jobs ready to run per queue',
    unit: 'jobs',
    query: 'max by (queue) (wavenexa_queue_depth)',
  },
  db_connections: {
    description: 'PostgreSQL connections per database',
    unit: 'connections',
    query: 'sum by (datname) (pg_stat_database_numbackends)',
  },
  redis_memory: {
    description: 'Redis memory used',
    unit: 'bytes',
    query: 'max(redis_memory_used_bytes)',
  },
  service_up: {
    description: 'Service probe status from the health monitor (1 = up)',
    unit: 'boolean',
    query: 'max by (service) (wavenexa_service_up)',
  },
};

export interface Sample {
  labels: Record<string, string>;
  value: number | null;
}
export interface Series {
  labels: Record<string, string>;
  points: [number, number | null][];
}

interface PromResponse {
  status: 'success' | 'error';
  data: { resultType: string; result: { metric: Record<string, string>; value?: [number, string]; values?: [number, string][] }[] };
}

const num = (v: string): number | null => {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const DURATION = /^(\d{1,4})([smhd])$/;
export function parseDuration(value: string): number {
  const m = DURATION.exec(value);
  if (!m) throw badRequest('INVALID_DURATION', 'Durations look like 30s, 15m, 6h or 7d');
  const factor = { s: 1, m: 60, h: 3600, d: 86400 }[m[2] as 's' | 'm' | 'h' | 'd'];
  return Number(m[1]) * factor;
}

export interface MetricsSource {
  readonly configured: boolean;
  instant(preset: string): Promise<{ preset: string; unit: string; description: string; samples: Sample[] }>;
  range(preset: string, rangeSeconds: number, stepSeconds: number): Promise<{ preset: string; unit: string; description: string; series: Series[] }>;
}

export class PrometheusClient implements MetricsSource {
  private readonly url: string;
  private readonly timeoutMs: number;
  private readonly overrides: Record<string, string>;

  constructor(url: string, timeoutMs: number, overrides: Record<string, string> = {}) {
    this.url = url;
    this.timeoutMs = timeoutMs;
    this.overrides = overrides;
  }

  get configured(): boolean {
    return Boolean(this.url);
  }

  private preset(name: string) {
    const preset = METRIC_PRESETS[name];
    if (!preset) throw badRequest('UNKNOWN_PRESET', `Unknown metric preset. Use one of: ${Object.keys(METRIC_PRESETS).join(', ')}`);
    if (!this.url) throw unavailable('PROMETHEUS_NOT_CONFIGURED', 'PROMETHEUS_URL is not set');
    return { ...preset, query: this.overrides[name] ?? preset.query };
  }

  async instant(name: string) {
    const preset = this.preset(name);
    const res = await requestJson<PromResponse>({
      upstream: 'prometheus',
      url: `${this.url}/api/v1/query?${new URLSearchParams({ query: preset.query })}`,
      timeoutMs: this.timeoutMs,
    });
    return {
      preset: name,
      unit: preset.unit,
      description: preset.description,
      samples: res.data.result.map((r) => ({ labels: r.metric, value: r.value ? num(r.value[1]) : null })),
    };
  }

  async range(name: string, rangeSeconds: number, stepSeconds: number) {
    const preset = this.preset(name);
    if (rangeSeconds / stepSeconds > 11_000) throw badRequest('TOO_MANY_POINTS', 'Increase step or reduce range (max 11000 points)');
    const end = Math.floor(Date.now() / 1000);
    const res = await requestJson<PromResponse>({
      upstream: 'prometheus',
      url: `${this.url}/api/v1/query_range?${new URLSearchParams({ query: preset.query, start: String(end - rangeSeconds), end: String(end), step: String(stepSeconds) })}`,
      timeoutMs: this.timeoutMs,
    });
    return {
      preset: name,
      unit: preset.unit,
      description: preset.description,
      series: res.data.result.map((r) => ({ labels: r.metric, points: (r.values ?? []).map(([t, v]): [number, number | null] => [t, num(v)]) })),
    };
  }
}
