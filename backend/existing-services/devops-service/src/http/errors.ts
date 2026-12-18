/** An error with an HTTP status and a stable machine-readable code. Its message is safe to return to callers. */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(status: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (code: string, message: string, details?: Record<string, unknown>) => new HttpError(400, code, message, details);
export const unauthorized = (message = 'Authentication required') => new HttpError(401, 'UNAUTHENTICATED', message);
export const forbidden = (message = 'Insufficient role for this operation') => new HttpError(403, 'FORBIDDEN', message);
export const notFound = (code = 'NOT_FOUND', message = 'Resource not found') => new HttpError(404, code, message);
export const notImplemented = (code: string, message: string) => new HttpError(501, code, message);
export const unavailable = (code: string, message: string) => new HttpError(503, code, message);

/**
 * Error raised by an upstream system (Kubernetes, Docker, Prometheus, Loki, Alertmanager, CI).
 * The caller sees only the upstream name and status: response bodies may contain internal details and are logged, not returned.
 */
export class UpstreamError extends HttpError {
  readonly upstream: string;
  readonly upstreamStatus: number | undefined;
  readonly upstreamBody: string | undefined;

  constructor(upstream: string, upstreamStatus: number | undefined, upstreamBody?: string) {
    const status = upstreamStatus === undefined ? 503 : upstreamStatus === 404 ? 404 : upstreamStatus === 409 ? 409 : 502;
    const code =
      upstreamStatus === undefined
        ? `${upstream.toUpperCase()}_UNREACHABLE`
        : upstreamStatus === 404
          ? `${upstream.toUpperCase()}_NOT_FOUND`
          : upstreamStatus === 409
            ? `${upstream.toUpperCase()}_CONFLICT`
            : `${upstream.toUpperCase()}_ERROR`;
    const message =
      upstreamStatus === undefined
        ? `${upstream} is unreachable`
        : upstreamStatus === 404
          ? `${upstream} reported the resource does not exist`
          : `${upstream} returned HTTP ${upstreamStatus}`;
    super(status, code, message, upstreamStatus === undefined ? undefined : { upstreamStatus });
    this.name = 'UpstreamError';
    this.upstream = upstream;
    this.upstreamStatus = upstreamStatus;
    this.upstreamBody = upstreamBody?.slice(0, 2_000);
  }
}
