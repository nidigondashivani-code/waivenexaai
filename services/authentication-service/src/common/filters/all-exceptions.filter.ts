import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { STATUS_CODES } from 'node:http';
import { isNotFound, isUniqueViolation } from '../../prisma/prisma-errors.js';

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

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('ExceptionFilter');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const body = this.toBody(exception, req.id ?? null);

    if (body.statusCode >= 500) {
      this.logger.error(
        `[${body.requestId}] ${req.method} ${req.originalUrl} -> ${body.statusCode}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }
    if (res.headersSent) return;
    res.status(body.statusCode).json(body);
  }

  private toBody(exception: unknown, requestId: string | null): ErrorBody {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const response = exception.getResponse();
      const body: ErrorBody = {
        statusCode,
        error: STATUS_CODES[statusCode] ?? 'Error',
        message: exception.message,
        requestId,
      };
      if (typeof response === 'string') {
        body.message = response;
      } else if (response && typeof response === 'object') {
        const r = response as Record<string, unknown>;
        if (typeof r.message === 'string' || Array.isArray(r.message)) body.message = r.message as string | string[];
        if (typeof r.error === 'string' && r.error !== body.message) body.error = r.error;
        if (typeof r.code === 'string') body.code = r.code;
        if (r.details && typeof r.details === 'object') body.details = r.details as Record<string, unknown>;
      }
      if (statusCode === HttpStatus.TOO_MANY_REQUESTS && !body.code) body.code = 'RATE_LIMITED';
      if (statusCode === HttpStatus.BAD_REQUEST && Array.isArray(body.message) && !body.code) {
        body.code = 'VALIDATION_FAILED';
      }
      return body;
    }
    if (isUniqueViolation(exception)) {
      return { statusCode: 409, error: 'Conflict', message: 'Resource already exists', requestId, code: 'CONFLICT' };
    }
    if (isNotFound(exception)) {
      return { statusCode: 404, error: 'Not Found', message: 'Resource not found', requestId, code: 'NOT_FOUND' };
    }
    return {
      statusCode: 500,
      error: 'Internal Server Error',
      message: 'An unexpected error occurred',
      requestId,
      code: 'INTERNAL_ERROR',
    };
  }
}
