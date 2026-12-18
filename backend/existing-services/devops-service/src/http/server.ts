import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { App } from '../app.ts';
import { log } from '../log.ts';
import { ANONYMOUS, requireRole } from './auth.ts';
import type { Principal } from './auth.ts';
import { HttpError, UpstreamError } from './errors.ts';
import type { Method, RequestContext } from './router.ts';

export const API_PREFIX = '/api/v1/devops';
const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

/** Own request counters for GET /metrics (Prometheus text format). Labelled by route pattern, never raw paths. */
class RequestMetrics {
  private readonly counts = new Map<string, number>();
  private readonly durations = new Map<string, { sum: number; count: number }>();

  observe(method: string, route: string, status: number, seconds: number): void {
    const key = `method="${method}",route="${route}",status="${status}"`;
    this.counts.set(key, (this.counts.get(key) ?? 0) + 1);
    const dKey = `method="${method}",route="${route}"`;
    const d = this.durations.get(dKey) ?? { sum: 0, count: 0 };
    d.sum += seconds;
    d.count += 1;
    this.durations.set(dKey, d);
  }

  render(extra: string[] = []): string {
    const lines = [
      '# HELP devops_http_requests_total Requests handled by the DevOps API.',
      '# TYPE devops_http_requests_total counter',
      ...[...this.counts].map(([labels, n]) => `devops_http_requests_total{${labels}} ${n}`),
      '# HELP devops_http_request_duration_seconds Request duration.',
      '# TYPE devops_http_request_duration_seconds summary',
      ...[...this.durations].flatMap(([labels, d]) => [
        `devops_http_request_duration_seconds_sum{${labels}} ${d.sum.toFixed(6)}`,
        `devops_http_request_duration_seconds_count{${labels}} ${d.count}`,
      ]),
      '# HELP process_resident_memory_bytes Resident memory.',
      '# TYPE process_resident_memory_bytes gauge',
      `process_resident_memory_bytes ${process.memoryUsage().rss}`,
      '# HELP process_uptime_seconds Process uptime.',
      '# TYPE process_uptime_seconds gauge',
      `process_uptime_seconds ${process.uptime().toFixed(0)}`,
      ...extra,
    ];
    return `${lines.join('\n')}\n`;
  }
}

function send(res: ServerResponse, status: number, payload: unknown, headers: Record<string, string> = {}): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
    ...headers,
  });
  res.end(body);
}

function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? 0);
    if (declared > limit) {
      reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', `Request body is limited to ${limit} bytes`));
      req.resume();
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, 'PAYLOAD_TOO_LARGE', `Request body is limited to ${limit} bytes`));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (size === 0) return resolve(undefined);
      const type = String(req.headers['content-type'] ?? '');
      if (!type.toLowerCase().startsWith('application/json')) return reject(new HttpError(415, 'UNSUPPORTED_MEDIA_TYPE', 'Send JSON (Content-Type: application/json)'));
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, 'INVALID_JSON', 'Request body is not valid JSON'));
      }
    });
    req.on('error', reject);
  });
}

export interface ServerHandle {
  server: Server;
  /** Readiness flips false at shutdown so load balancers drain first. */
  setReady(ready: boolean): void;
}

export function createHttpServer(app: App, options: { extraMetrics?: () => string[] } = {}): ServerHandle {
  const { router, authenticator, mutationLimiter, services } = app;
  const { config } = services;
  const metrics = new RequestMetrics();
  let ready = true;

  const server = createServer(async (req, res) => {
    const started = performance.now();
    const headerId = String(req.headers['x-request-id'] ?? '');
    const requestId = REQUEST_ID.test(headerId) ? headerId : randomUUID();
    res.setHeader('x-request-id', requestId);
    const url = new URL(req.url ?? '/', 'http://localhost');
    const method = (req.method ?? 'GET').toUpperCase();
    let routeLabel = 'unmatched';
    let principal: Principal = ANONYMOUS;
    let auditAction: string | undefined;
    let auditTarget = '';

    const finish = (status: number, code?: string) => {
      const seconds = (performance.now() - started) / 1000;
      metrics.observe(method, routeLabel, status, seconds);
      if (routeLabel.startsWith('/live') || routeLabel.startsWith('/ready') || routeLabel === '/healthz' || routeLabel === '/metrics') return;
      log(status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info', 'request', {
        method,
        path: url.pathname,
        route: routeLabel,
        status,
        durationMs: Math.round(seconds * 1000),
        requestId,
        actor: principal.actor,
        code,
      });
    };

    try {
      // Probes and own metrics: unauthenticated, outside the API prefix.
      if (method === 'GET' && (url.pathname === '/livez' || url.pathname === '/healthz')) {
        routeLabel = url.pathname;
        send(res, 200, { status: 'ok', service: config.serviceName, version: config.version });
        return finish(200);
      }
      if (method === 'GET' && url.pathname === '/readyz') {
        routeLabel = '/readyz';
        const status = ready ? 200 : 503;
        send(res, status, { status: ready ? 'ready' : 'draining' });
        return finish(status);
      }
      if (method === 'GET' && url.pathname === '/metrics') {
        routeLabel = '/metrics';
        const text = metrics.render(options.extraMetrics?.() ?? []);
        res.writeHead(200, { 'content-type': 'text/plain; version=0.0.4; charset=utf-8' });
        res.end(text);
        return finish(200);
      }

      if (config.corsOrigins.length && req.headers.origin && config.corsOrigins.includes(req.headers.origin)) {
        res.setHeader('access-control-allow-origin', req.headers.origin);
        res.setHeader('vary', 'Origin');
        if (method === 'OPTIONS') {
          res.writeHead(204, {
            'access-control-allow-methods': 'GET, POST',
            'access-control-allow-headers': 'authorization, content-type, x-request-id',
            'access-control-max-age': '600',
          });
          res.end();
          return finish(204);
        }
      }

      if (!url.pathname.startsWith(`${API_PREFIX}/`) || !METHODS.has(method)) throw new HttpError(404, 'NOT_FOUND', 'Unknown endpoint');
      const match = router.match(method, url.pathname.slice(API_PREFIX.length));
      if (!match) throw new HttpError(404, 'NOT_FOUND', 'Unknown endpoint');
      routeLabel = match.route.pattern;
      auditAction = match.route.audit;
      auditTarget = Object.values(match.params).join('/') || match.route.pattern;

      principal = authenticator.authenticate(req.headers.authorization);
      requireRole(principal, match.route.role);

      if (auditAction) mutationLimiter.consume(principal.actor);
      const body = method === 'GET' ? undefined : await readBody(req, config.maxBodyBytes);
      const ctx: RequestContext = {
        req,
        res,
        method: method as Method,
        path: url.pathname,
        params: match.params,
        query: url.searchParams,
        body,
        principal,
        requestId,
        status: 200,
      };
      const data = await match.route.handler(ctx);
      if (auditAction) {
        services.audit.write({ actor: principal.actor, role: principal.role, action: auditAction, target: auditTarget, result: 'success', requestId, status: ctx.status });
      }
      send(res, ctx.status, { data: data ?? null });
      return finish(ctx.status);
    } catch (err) {
      const httpError = err instanceof HttpError ? err : null;
      const status = httpError?.status ?? 500;
      const code = httpError?.code ?? 'INTERNAL_ERROR';
      if (!httpError) log('error', 'unhandled_error', { requestId, error: err instanceof Error ? err.message : String(err), stack: err instanceof Error ? err.stack : undefined });
      if (err instanceof UpstreamError && err.upstreamBody) log('debug', 'upstream_body', { requestId, upstream: err.upstream, body: err.upstreamBody });

      if (status === 401 || status === 403) {
        log('warn', 'auth_denied', { requestId, route: routeLabel, status, code, actor: principal.actor, ip: req.socket.remoteAddress });
      }
      if (auditAction) {
        services.audit.write({
          actor: principal.actor,
          role: principal.role,
          action: auditAction,
          target: auditTarget,
          result: status === 401 || status === 403 || status === 429 ? 'denied' : 'failure',
          requestId,
          status,
          code,
        });
      }
      const headers: Record<string, string> = {};
      if (status === 429 && httpError?.details?.retryAfterSeconds) headers['retry-after'] = String(httpError.details.retryAfterSeconds);
      if (status === 401) headers['www-authenticate'] = 'Bearer';
      if (!res.headersSent) {
        send(res, status, { error: { code, message: httpError?.message ?? 'Internal error', ...(httpError?.details ? { details: httpError.details } : {}), requestId } }, headers);
      } else {
        res.destroy();
      }
      return finish(status, code);
    }
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 120_000;
  return { server, setReady: (value) => (ready = value) };
}
