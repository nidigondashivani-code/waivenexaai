import type { ErrorRequestHandler, Request, RequestHandler } from 'express';
import { rm } from 'node:fs/promises';
import { STATUS_CODES } from 'node:http';
import { isEnvelopePath } from '#app/constants/api.js';
import { HttpStatus } from '#app/constants/http-status.js';
import type { FailureBody } from '#app/helpers/envelope.js';
import { Logger } from '#app/logs/logger.js';
import { isNotFound, isUniqueViolation } from '#app/prisma/prisma-errors.js';
import { HttpException, NotFoundException, ValidationException } from '#app/utils/http-exceptions.js';

/** Consistent error body for every failure. */
export interface ErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string | null;
  /** Machine-readable code, e.g. EMAIL_NOT_VERIFIED (present when known). */
  code?: string;
  /** Extra structured data, e.g. { retryAfterSeconds } or { remainingAttempts }. */
  details?: Record<string, unknown>;
}

const logger = new Logger('ErrorHandler');

export const notFound: RequestHandler = (req) => {
  throw new NotFoundException(`Cannot ${req.method} ${req.originalUrl}`);
};

/** Last middleware: turns anything thrown into an {@link ErrorBody}. Unexpected errors are logged and hidden. */
export const errorHandler: ErrorRequestHandler = async (err: unknown, req, res, next) => {
  const body = toErrorBody(err, req);
  if (body.statusCode >= 500) {
    const detail = err instanceof Error ? err.stack : String(err);
    logger.error(`[${body.requestId}] ${req.method} ${req.originalUrl.split('?')[0]} -> ${body.statusCode}`, detail);
  }
  // Too late for an error body: let Express close the connection, so the client sees the failure.
  if (res.headersSent) return next(err);
  // A failed request leaves no temporary upload behind.
  if (req.file?.path) await rm(req.file.path, { force: true }).catch(() => undefined);
  // Content headers a handler set for the successful answer must not describe the error.
  for (const name of ['Content-Type', 'Content-Disposition', 'Content-Length']) res.removeHeader(name);
  res.status(body.statusCode).json(isEnvelopePath(req.originalUrl) ? toFailureBody(body, err) : body);
};

/** The same error in the format of the /api endpoints. */
function toFailureBody({ message, code, details, requestId }: ErrorBody, err: unknown): FailureBody {
  const list = Array.isArray(message);
  const errors = err instanceof ValidationException ? err.fields : list ? message.map((m) => ({ message: m })) : [];
  return { success: false, message: list ? 'Validation failed' : message, errors, ...(code ? { code } : {}), ...(details ? { details } : {}), requestId };
}

export function toErrorBody(err: unknown, req: Request): ErrorBody {
  const requestId = req.id ?? null;
  const exception = err instanceof HttpException ? err : fromHttpError(err);
  if (exception) {
    const statusCode = exception.getStatus();
    const body: ErrorBody = { statusCode, error: STATUS_CODES[statusCode] ?? 'Error', message: exception.message, requestId };
    const r = exception.getResponse() as Record<string, unknown>;
    if (typeof r.message === 'string' || Array.isArray(r.message)) body.message = r.message as string | string[];
    if (typeof r.error === 'string' && r.error !== body.message) body.error = r.error;
    if (typeof r.code === 'string') body.code = r.code;
    if (r.details && typeof r.details === 'object') body.details = r.details as Record<string, unknown>;
    if (statusCode === HttpStatus.TOO_MANY_REQUESTS && !body.code) body.code = 'RATE_LIMITED';
    if (statusCode === HttpStatus.BAD_REQUEST && Array.isArray(body.message) && !body.code) body.code = 'VALIDATION_FAILED';
    return body;
  }
  if (isUniqueViolation(err)) return { statusCode: 409, error: 'Conflict', message: 'Resource already exists', requestId, code: 'CONFLICT' };
  if (isNotFound(err)) return { statusCode: 404, error: 'Not Found', message: 'Resource not found', requestId, code: 'NOT_FOUND' };
  return { statusCode: 500, error: 'Internal Server Error', message: 'An unexpected error occurred', requestId, code: 'INTERNAL_ERROR' };
}

/** Errors from Express and its body parsers (malformed JSON, body too large, bad URL encoding). */
function fromHttpError(err: unknown): HttpException | null {
  if (!(err instanceof Error)) return null;
  const { status, expose } = err as Error & { status?: unknown; expose?: unknown };
  if (typeof status !== 'number' || status < 400 || status > 499) return null;
  return new HttpException(expose === false ? (STATUS_CODES[status] ?? 'Error') : err.message, status);
}
