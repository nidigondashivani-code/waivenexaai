import { Logger } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { RequestContext } from '#common/services/context/request-context.js';

const logger = new Logger('HTTP');

/**
 * One structured line per request: method, path, status, duration, request id, user / API key and
 * organization. JSON when LOG_FORMAT=json (production default) so log shippers can index fields.
 */
export function createHttpLogger(format: 'json' | 'pretty') {
  return function httpLogger(req: Request, res: Response, next: NextFunction): void {
    const started = process.hrtime.bigint();
    res.once('close', () => {
      const aborted = !res.writableFinished;
      if (req.originalUrl.startsWith('/api/v1/health')) return;
      const ctx = RequestContext.get();
      const entry = {
        method: req.method,
        path: req.originalUrl.split('?')[0],
        status: res.statusCode,
        durationMs: Number((process.hrtime.bigint() - started) / 1_000_000n),
        requestId: req.id,
        userId: ctx?.userId,
        apiKeyId: ctx?.apiKeyId,
        organizationId: ctx?.organizationId,
        ip: ctx?.ip,
        aborted: aborted || undefined,
        characters: res.getHeader('x-voice-characters'),
      };
      const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 || aborted ? 'warn' : 'log';
      if (format === 'json') {
        process.stdout.write(`${JSON.stringify({ level, time: new Date().toISOString(), msg: 'request', ...entry })}\n`);
      } else {
        logger[level](`${entry.method} ${entry.path} ${entry.status} ${entry.durationMs}ms [${entry.requestId}]${aborted ? ' aborted' : ''}${entry.characters ? ` characters=${entry.characters}` : ''}`);
      }
    });
    next();
  };
}
