import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { RequestContext } from '#common/services/context/request-context.js';
import { getRequestMeta } from '../http/request-meta.js';

export const REQUEST_ID_HEADER = 'x-request-id';
const SAFE_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * Accepts a well-formed incoming x-request-id or generates one; echoes it on the response,
 * and opens the RequestContext for everything that runs while handling this request.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.headers[REQUEST_ID_HEADER];
  const id = typeof incoming === 'string' && SAFE_ID.test(incoming) ? incoming : randomUUID();
  req.id = id;
  res.setHeader(REQUEST_ID_HEADER, id);
  const meta = getRequestMeta(req);
  RequestContext.run(
    { requestId: id, ip: meta.ip, userAgent: meta.userAgent, method: req.method, path: req.originalUrl?.split('?')[0] },
    next,
  );
}
