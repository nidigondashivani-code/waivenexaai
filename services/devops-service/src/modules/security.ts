import type { Services } from '../app.ts';
import type { Router } from '../http/router.ts';
import { intQuery, timeRange } from '../http/validate.ts';
import { quote } from '../providers/loki.ts';

/**
 * Security events, merged from two sources:
 *  - logs: control-plane audit records and auth denials, and API/gateway responses 401, 403 and 429
 *  - alerts: Alertmanager alerts labelled category="security"
 * Either source may be unavailable; the response lists which ones answered.
 */
export function securityEventsQuery(environment: string): string {
  return (
    `{service=~".+", environment=${quote(environment)}} ` +
    '|~ `"msg":"(audit|auth_denied)"|"status":(401|403|429)[,}]`'
  );
}

export function register(router: Router, { logs, alerts, config }: Services): void {
  router.get('/security/events', { role: 'viewer' }, async (ctx) => {
    const { startNs, endNs } = timeRange(ctx.query, '24h');
    const limit = intQuery(ctx.query, 'limit', 200, 1, 2000);
    const environment = ctx.query.get('environment') ?? config.appEnv;
    const env = /^[A-Za-z0-9_.-]{1,64}$/.test(environment) ? environment : config.appEnv;

    const [logResult, alertResult] = await Promise.allSettled([
      logs.queryRaw(securityEventsQuery(env), startNs, endNs, limit),
      alerts.list({ active: true, silenced: true, labels: { category: 'security' } }),
    ]);

    const events = [
      ...(logResult.status === 'fulfilled'
        ? logResult.value.map((e) => ({
            source: 'log' as const,
            time: e.timestamp,
            service: e.labels.service ?? null,
            kind: classify(e.fields),
            actor: (e.fields?.actor as string | undefined) ?? (e.fields?.userId as string | undefined) ?? null,
            organizationId: (e.fields?.organizationId as string | undefined) ?? null,
            detail: e.fields ? pick(e.fields) : { line: e.line.slice(0, 500) },
          }))
        : []),
      ...(alertResult.status === 'fulfilled'
        ? alertResult.value.map((a) => ({
            source: 'alert' as const,
            time: a.startsAt,
            service: a.service,
            kind: a.name,
            actor: null,
            organizationId: null,
            detail: { severity: a.severity, summary: a.summary, state: a.state },
          }))
        : []),
    ].sort((a, b) => b.time.localeCompare(a.time));

    return {
      sources: { logs: logResult.status === 'fulfilled' ? 'ok' : 'unavailable', alerts: alertResult.status === 'fulfilled' ? 'ok' : 'unavailable' },
      count: events.length,
      events: events.slice(0, limit),
    };
  });
}

function classify(fields: Record<string, unknown> | null): string {
  if (!fields) return 'unknown';
  if (fields.msg === 'audit') return `audit:${String(fields.action ?? 'unknown')}:${String(fields.result ?? '')}`;
  if (fields.msg === 'auth_denied') return 'auth_denied';
  const status = Number(fields.status);
  return status === 401 ? 'unauthenticated' : status === 403 ? 'forbidden' : status === 429 ? 'rate_limited' : 'unknown';
}

/** Allowlisted fields only: request logs also carry IPs and paths that are fine here, never headers or bodies. */
function pick(fields: Record<string, unknown>): Record<string, unknown> {
  const keep = ['method', 'path', 'status', 'requestId', 'ip', 'action', 'target', 'result', 'role', 'code'];
  return Object.fromEntries(keep.filter((k) => fields[k] !== undefined).map((k) => [k, fields[k]]));
}
