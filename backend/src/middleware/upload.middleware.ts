import type { RequestHandler } from 'express';
import multer, { MulterError, type Options } from 'multer';
import { rm } from 'node:fs/promises';
import { BadRequestException, type HttpException, PayloadTooLargeException, UnsupportedMediaTypeException } from '#app/utils/http-exceptions.js';

/** Limits multer leaves open, which would let one small request build a huge body. */
const DEFAULT_LIMITS = { fieldNestingDepth: 32, fieldArrayIndexLimit: 1000, parts: 1000 };

export interface UploadOptions {
  limits?: Exclude<Options['limits'], (...args: never[]) => unknown>;
  /** Folder for temporary files (memory when omitted). */
  dest?: string;
  defParamCharset?: string;
  /** Error for a file over `limits.fileSize` (default: 413 "File too large"). */
  tooLarge?: () => HttpException;
}

/** Reads one multipart file into `req.file`. Requests of other content types pass through. */
export const uploadFile = (field: string, options: UploadOptions = {}): RequestHandler => run(options, (m) => m.single(field));

/** Reads up to `maxCount` multipart files into `req.files`. */
export const uploadFiles = (field: string, maxCount: number, options: UploadOptions = {}): RequestHandler =>
  run(options, (m) => m.array(field, maxCount));

function run({ tooLarge, ...options }: UploadOptions, select: (m: multer.Multer) => RequestHandler): RequestHandler {
  const handler = select(multer({ ...options, limits: { ...DEFAULT_LIMITS, ...options.limits } } as Options));
  return (req, res, next) => {
    // The error handler deletes the temporary file of a failed request; this covers clients that disconnect.
    if (options.dest) {
      res.once('close', () => {
        if (req.file?.path) void rm(req.file.path, { force: true }).catch(() => undefined);
      });
    }
    handler(req, res, (err?: unknown) => {
      if (err) return next(toHttpException(err, tooLarge));
      if (hasPrototypeKey(req.body)) return next(new BadRequestException('Invalid field name'));
      next();
    });
  };
}

function toHttpException(err: unknown, tooLarge?: () => HttpException): unknown {
  if (!(err instanceof Error)) return err;
  const cause = { cause: err };
  if (err instanceof MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') return tooLarge?.() ?? new PayloadTooLargeException(err.message, cause);
    return new BadRequestException(err.field ? `${err.message} - ${err.field}` : err.message, cause);
  }
  if (err.message.startsWith('Unsupported content type')) return new UnsupportedMediaTypeException('Unsupported content type', cause);
  if (err.message === 'Multipart: Boundary not found') return new BadRequestException(err.message, cause);
  if (/^(Malformed part header|Unexpected end of (form|file))$/.test(err.message)) return new BadRequestException(`Multipart: ${err.message}`, cause);
  return err;
}

/** multer builds nested bodies from field names such as `__proto__[x]`; those are refused. */
function hasPrototypeKey(body: unknown): boolean {
  const pending = [body];
  while (pending.length) {
    const value = pending.pop();
    if (!value || typeof value !== 'object') continue;
    if (Object.hasOwn(value, '__proto__')) return true;
    const own = Object.hasOwn(value, 'constructor') ? (value as Record<string, unknown>)['constructor'] : null;
    if (own && typeof own === 'object' && Object.hasOwn(own, 'prototype')) return true;
    pending.push(...Object.values(value));
  }
  return false;
}
