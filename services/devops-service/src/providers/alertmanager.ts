import { unavailable } from '../http/errors.ts';
import { requestJson } from './http-client.ts';

export interface AlertSummary {
  fingerprint: string;
  name: string;
  severity: string;
  category: string | null;
  service: string | null;
  environment: string | null;
  state: string;
  startsAt: string;
  summary: string | null;
  description: string | null;
  labels: Record<string, string>;
}

export interface SilenceRequest {
  matchers: { name: string; value: string; isRegex?: boolean }[];
  durationMinutes: number;
  comment: string;
  createdBy: string;
}

interface AmAlert {
  fingerprint: string;
  labels: Record<string, string>;
  annotations: Record<string, string>;
  startsAt: string;
  status: { state: string };
}

export interface AlertSource {
  readonly configured: boolean;
  list(filter?: { active?: boolean; silenced?: boolean; labels?: Record<string, string> }): Promise<AlertSummary[]>;
  silence(request: SilenceRequest): Promise<{ silenceId: string; endsAt: string }>;
}

export class AlertmanagerClient implements AlertSource {
  private readonly url: string;
  private readonly timeoutMs: number;

  constructor(url: string, timeoutMs: number) {
    this.url = url;
    this.timeoutMs = timeoutMs;
  }

  get configured(): boolean {
    return Boolean(this.url);
  }

  private ensure(): void {
    if (!this.url) throw unavailable('ALERTMANAGER_NOT_CONFIGURED', 'ALERTMANAGER_URL is not set');
  }

  async list(filter: { active?: boolean; silenced?: boolean; labels?: Record<string, string> } = {}): Promise<AlertSummary[]> {
    this.ensure();
    const params = new URLSearchParams({ active: String(filter.active ?? true), silenced: String(filter.silenced ?? false), inhibited: 'false' });
    for (const [name, value] of Object.entries(filter.labels ?? {})) params.append('filter', `${name}="${value.replace(/"/g, '')}"`);
    const alerts = await requestJson<AmAlert[]>({ upstream: 'alertmanager', url: `${this.url}/api/v2/alerts?${params}`, timeoutMs: this.timeoutMs });
    return alerts
      .map((a) => ({
        fingerprint: a.fingerprint,
        name: a.labels.alertname ?? 'unknown',
        severity: a.labels.severity ?? 'none',
        category: a.labels.category ?? null,
        service: a.labels.service ?? a.labels.job ?? null,
        environment: a.labels.environment ?? null,
        state: a.status.state,
        startsAt: a.startsAt,
        summary: a.annotations.summary ?? null,
        description: a.annotations.description ?? null,
        labels: a.labels,
      }))
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  }

  async silence(request: SilenceRequest): Promise<{ silenceId: string; endsAt: string }> {
    this.ensure();
    const startsAt = new Date();
    const endsAt = new Date(startsAt.getTime() + request.durationMinutes * 60_000);
    const res = await requestJson<{ silenceID: string }>({
      upstream: 'alertmanager',
      url: `${this.url}/api/v2/silences`,
      method: 'POST',
      body: {
        matchers: request.matchers.map((m) => ({ name: m.name, value: m.value, isRegex: m.isRegex ?? false, isEqual: true })),
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        createdBy: request.createdBy,
        comment: request.comment,
      },
      timeoutMs: this.timeoutMs,
    });
    return { silenceId: res.silenceID, endsAt: endsAt.toISOString() };
  }
}
