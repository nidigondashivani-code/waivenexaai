import type { Services } from '../app.ts';
import { HttpError } from '../http/errors.ts';
import type { Router } from '../http/router.ts';
import { METRIC_PRESETS, parseDuration } from '../providers/prometheus.ts';
import { clusterHealth } from './cluster.ts';

const OVERVIEW_PRESETS = ['cpu', 'memory', 'disk', 'request_rate', 'error_rate', 'latency_p95', 'ai_requests', 'voice_requests', 'whatsapp_requests', 'model_requests', 'queue_depth', 'db_connections', 'redis_memory'];

export function register(router: Router, services: Services): void {
  const { metrics, alerts } = services;

  router.get('/metrics', { role: 'viewer' }, () =>
    Object.entries(METRIC_PRESETS).map(([name, p]) => ({ name, description: p.description, unit: p.unit })),
  );

  /** Instant value, or a series with ?range=6h&step=1m. */
  router.get('/metrics/:preset', { role: 'viewer' }, (ctx) => {
    const preset = ctx.params.preset as string;
    const range = ctx.query.get('range');
    if (!range) return metrics.instant(preset);
    const rangeSeconds = parseDuration(range);
    const stepSeconds = ctx.query.get('step') ? parseDuration(ctx.query.get('step') as string) : Math.max(15, Math.ceil(rangeSeconds / 300));
    return metrics.range(preset, rangeSeconds, stepSeconds);
  });

  /** One call for a dashboard: health, firing alerts and the headline metrics. Partial data rather than failure. */
  router.get('/monitoring/overview', { role: 'viewer' }, async () => {
    const [health, alertList, ...values] = await Promise.all([
      clusterHealth(services),
      alerts.configured ? alerts.list().catch((err: unknown) => errorOf(err)) : Promise.resolve(errorOf(new HttpError(503, 'ALERTMANAGER_NOT_CONFIGURED', 'not configured'))),
      ...OVERVIEW_PRESETS.map((p) => (metrics.configured ? metrics.instant(p).catch((err: unknown) => errorOf(err)) : Promise.resolve(errorOf(new HttpError(503, 'PROMETHEUS_NOT_CONFIGURED', 'not configured'))))),
    ]);
    const firing = Array.isArray(alertList) ? alertList : null;
    return {
      health,
      alerts: firing
        ? { firing: firing.length, critical: firing.filter((a) => a.severity === 'critical').length, warning: firing.filter((a) => a.severity === 'warning').length }
        : alertList,
      metrics: Object.fromEntries(OVERVIEW_PRESETS.map((p, i) => [p, values[i]])),
    };
  });
}

function errorOf(err: unknown): { error: { code: string; message: string } } {
  return err instanceof HttpError ? { error: { code: err.code, message: err.message } } : { error: { code: 'UNAVAILABLE', message: 'Source unavailable' } };
}
