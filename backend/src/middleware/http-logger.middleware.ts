import type { Request, RequestHandler, Response } from 'express';
import morgan from 'morgan';
import { RequestContext, type RequestContextStore } from '#app/utils/request-context.js';

const contexts = new WeakMap<object, RequestContextStore>();

/**
 * One line per request: method, path (never the query, which can carry tokens), status, duration,
 * request id, user / API key and organization. JSON when LOG_FORMAT=json (production default).
 * Health probes are not logged.
 */
export function createHttpLogger(format: 'json' | 'pretty'): RequestHandler {
  const log = morgan<Request, Response>(
    (tokens, req, res) => {
      const ctx = contexts.get(req);
      const aborted = !res.writableFinished;
      const characters = res.getHeader('x-voice-characters');
      const entry = {
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Math.round(Number(tokens['total-time']?.(req, res) ?? 0)),
        requestId: req.id,
        userId: ctx?.userId,
        apiKeyId: ctx?.apiKeyId,
        organizationId: ctx?.organizationId,
        ip: ctx?.ip,
        aborted: aborted || undefined,
        characters,
      };
      const time = new Date().toISOString();
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 || aborted ? 'warn' : 'log';
      if (format === 'json') return JSON.stringify({ level, time, msg: 'request', ...entry });
      const label = { error: 'ERROR', warn: 'WARN', log: 'INFO' }[level];
      const notes = `${aborted ? ' aborted' : ''}${characters ? ` characters=${String(characters)}` : ''}`;
      return `${time} ${label} [HTTP] ${entry.method} ${entry.path} ${entry.status} ${entry.durationMs}ms [${entry.requestId}]${notes}`;
    },
    { skip: (req) => /^\/api\/v1\/health(\/|\?|$)/.test(req.originalUrl) },
  );
  return (req, res, next) => {
    // The line is written after the request's async context has ended, so keep a reference to it.
    const ctx = RequestContext.get();
    if (ctx) contexts.set(req, ctx);
    log(req, res, next);
  };
}
