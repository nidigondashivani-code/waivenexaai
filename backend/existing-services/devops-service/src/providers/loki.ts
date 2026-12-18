import { badRequest, unavailable } from '../http/errors.ts';
import { requestJson } from './http-client.ts';

/**
 * Loki stores every service's JSON log lines with the labels environment, service and level, and
 * organization_id / request_id as structured metadata (high cardinality, so not labels). Clients pass
 * filters, never LogQL: values are validated and quoted here.
 */

export interface LogFilter {
  service?: string;
  level?: string;
  environment?: string;
  organizationId?: string;
  requestId?: string;
  contains?: string;
  startNs: bigint;
  endNs: bigint;
  limit: number;
}

export interface LogEntry {
  timestamp: string;
  labels: Record<string, string>;
  line: string;
  fields: Record<string, unknown> | null;
}

const LABEL_VALUE = /^[A-Za-z0-9_.:-]{1,128}$/;

/** LogQL string literal (Go-style double-quoted). */
export function quote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`;
}

function checked(name: string, value: string | undefined): string | undefined {
  if (value === undefined || value === '') return undefined;
  if (!LABEL_VALUE.test(value)) throw badRequest('INVALID_FILTER', `Invalid ${name} filter`);
  return value;
}

export function buildLogQuery(filter: Omit<LogFilter, 'startNs' | 'endNs' | 'limit'>): string {
  const matchers: string[] = [];
  const service = checked('service', filter.service);
  const level = checked('level', filter.level);
  const environment = checked('environment', filter.environment);
  matchers.push(service ? `service=${quote(service)}` : 'service=~".+"');
  if (level) matchers.push(`level=${quote(level)}`);
  if (environment) matchers.push(`environment=${quote(environment)}`);
  let query = `{${matchers.join(', ')}}`;
  const org = checked('organizationId', filter.organizationId);
  if (org) query += ` | organization_id=${quote(org)}`;
  const requestId = checked('requestId', filter.requestId);
  if (requestId) query += ` | request_id=${quote(requestId)}`;
  if (filter.contains) {
    if (filter.contains.length > 200) throw badRequest('INVALID_FILTER', 'contains is limited to 200 characters');
    query += ` |= ${quote(filter.contains)}`;
  }
  return query;
}

interface LokiResponse {
  status: string;
  data: { resultType: string; result: { stream: Record<string, string>; values: [string, string][] }[] };
}

export interface LogSource {
  readonly configured: boolean;
  query(filter: LogFilter): Promise<LogEntry[]>;
  queryRaw(logql: string, startNs: bigint, endNs: bigint, limit: number): Promise<LogEntry[]>;
}

export class LokiClient implements LogSource {
  private readonly url: string;
  private readonly tenant: string;
  private readonly timeoutMs: number;

  constructor(url: string, tenant: string, timeoutMs: number) {
    this.url = url;
    this.tenant = tenant;
    this.timeoutMs = timeoutMs;
  }

  get configured(): boolean {
    return Boolean(this.url);
  }

  query(filter: LogFilter): Promise<LogEntry[]> {
    return this.queryRaw(buildLogQuery(filter), filter.startNs, filter.endNs, filter.limit);
  }

  /** For queries built in this service only (security events); never pass client input here. */
  async queryRaw(logql: string, startNs: bigint, endNs: bigint, limit: number): Promise<LogEntry[]> {
    if (!this.url) throw unavailable('LOKI_NOT_CONFIGURED', 'LOKI_URL is not set');
    const params = new URLSearchParams({ query: logql, start: String(startNs), end: String(endNs), limit: String(limit), direction: 'backward' });
    const res = await requestJson<LokiResponse>({
      upstream: 'loki',
      url: `${this.url}/loki/api/v1/query_range?${params}`,
      headers: this.tenant ? { 'X-Scope-OrgID': this.tenant } : {},
      timeoutMs: this.timeoutMs,
    });
    const entries: LogEntry[] = [];
    for (const stream of res.data.result) {
      for (const [ts, line] of stream.values) {
        let fields: Record<string, unknown> | null = null;
        try {
          const parsed: unknown = JSON.parse(line);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) fields = parsed as Record<string, unknown>;
        } catch {
          /* plain-text line */
        }
        entries.push({ timestamp: new Date(Number(BigInt(ts) / 1_000_000n)).toISOString(), labels: stream.stream, line, fields });
      }
    }
    return entries.sort((a, b) => b.timestamp.localeCompare(a.timestamp)).slice(0, limit);
  }
}
