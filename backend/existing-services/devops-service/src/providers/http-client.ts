import http from 'node:http';
import https from 'node:https';
import { UpstreamError } from '../http/errors.ts';
import { log } from '../log.ts';

export interface UpstreamRequest {
  /** Upstream system name, used in error codes and logs (e.g. "kubernetes"). */
  upstream: string;
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: unknown;
  /** Explicit content type for `body` (default application/json). */
  contentType?: string;
  timeoutMs: number;
  ca?: string | Buffer;
  socketPath?: string;
  /** Upper bound on the response body. */
  maxBytes?: number;
}

export interface UpstreamResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

const DEFAULT_MAX_BYTES = 16 * 1024 * 1024;

/** Minimal HTTP client on node:http/https: TLS CA pinning, unix sockets, timeouts and size limits; no dependencies. */
export function request(options: UpstreamRequest): Promise<UpstreamResponse> {
  const url = new URL(options.url);
  const isHttps = url.protocol === 'https:';
  const payload =
    options.body === undefined
      ? undefined
      : Buffer.isBuffer(options.body)
        ? options.body
        : Buffer.from(typeof options.body === 'string' ? options.body : JSON.stringify(options.body));
  const headers: Record<string, string> = { accept: 'application/json', ...options.headers };
  if (payload) {
    headers['content-type'] = options.contentType ?? headers['content-type'] ?? 'application/json';
    headers['content-length'] = String(payload.length);
  }
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;

  return new Promise((resolve, reject) => {
    const req = (isHttps ? https : http).request(
      {
        protocol: url.protocol,
        hostname: options.socketPath ? undefined : url.hostname.replace(/^\[|\]$/g, ''),
        port: options.socketPath ? undefined : url.port || (isHttps ? 443 : 80),
        socketPath: options.socketPath,
        path: `${url.pathname}${url.search}`,
        method: options.method ?? 'GET',
        headers,
        ca: options.ca,
        timeout: options.timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) {
            req.destroy(new Error('Upstream response too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      },
    );
    req.on('timeout', () => req.destroy(new Error(`Upstream timeout after ${options.timeoutMs}ms`)));
    req.on('error', (err) => {
      log('warn', 'upstream_unreachable', { upstream: options.upstream, error: err.message });
      reject(new UpstreamError(options.upstream, undefined));
    });
    if (payload) req.write(payload);
    req.end();
  });
}

/** Requests JSON; any non-2xx status becomes an UpstreamError (body logged, never returned to the caller). */
export async function requestJson<T = unknown>(options: UpstreamRequest): Promise<T> {
  const res = await request(options);
  const text = res.body.toString('utf8');
  if (res.status < 200 || res.status >= 300) {
    log('warn', 'upstream_error', { upstream: options.upstream, status: res.status, method: options.method ?? 'GET', path: new URL(options.url).pathname });
    throw new UpstreamError(options.upstream, res.status, text);
  }
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new UpstreamError(options.upstream, res.status, 'invalid JSON');
  }
}

/** Requests plain text (logs). */
export async function requestText(options: UpstreamRequest): Promise<string> {
  const res = await request(options);
  if (res.status < 200 || res.status >= 300) throw new UpstreamError(options.upstream, res.status, res.body.toString('utf8'));
  return res.body.toString('utf8');
}
