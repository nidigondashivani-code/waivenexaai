import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Role } from '../config.ts';
import type { Principal } from './auth.ts';
import { HttpError } from './errors.ts';

export type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  method: Method;
  path: string;
  params: Record<string, string>;
  query: URLSearchParams;
  body: unknown;
  principal: Principal;
  requestId: string;
  /** Response status for a successful result (default 200). */
  status: number;
}

export interface RouteOptions {
  /** Minimum role. Mutations name an audit action. */
  role: Role;
  /** Audit action name; set for every state-changing route. */
  audit?: string;
}

export type Handler = (ctx: RequestContext) => Promise<unknown> | unknown;

export interface Route extends RouteOptions {
  method: Method;
  pattern: string;
  segments: string[];
  handler: Handler;
}

export interface RouteMatch {
  route: Route;
  params: Record<string, string>;
}

/** Path parameters: Kubernetes names, Docker ids, backup ids, CI run ids. Anything else is rejected before a handler runs. */
const PARAM = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,252}$/;

export class Router {
  readonly routes: Route[] = [];

  add(method: Method, pattern: string, options: RouteOptions, handler: Handler): this {
    this.routes.push({ method, pattern, segments: split(pattern), handler, ...options });
    return this;
  }

  get(pattern: string, options: RouteOptions, handler: Handler): this {
    return this.add('GET', pattern, options, handler);
  }

  post(pattern: string, options: RouteOptions, handler: Handler): this {
    return this.add('POST', pattern, options, handler);
  }

  /**
   * Resolves a request. Returns null when no route has this path; throws 405 when the path exists for
   * another method, and 400 for a malformed path parameter.
   */
  match(method: string, path: string): RouteMatch | null {
    const parts = split(path);
    let pathExists = false;
    for (const route of this.routes) {
      const params = matchSegments(route.segments, parts);
      if (!params) continue;
      pathExists = true;
      if (route.method !== method) continue;
      for (const [name, value] of Object.entries(params)) {
        if (!PARAM.test(value)) throw new HttpError(400, 'INVALID_PARAMETER', `Invalid path parameter: ${name}`);
      }
      return { route, params };
    }
    if (pathExists) throw new HttpError(405, 'METHOD_NOT_ALLOWED', `Method ${method} is not allowed on this path`);
    return null;
  }
}

function split(path: string): string[] {
  return path.split('/').filter(Boolean);
}

function matchSegments(pattern: string[], parts: string[]): Record<string, string> | null {
  if (pattern.length !== parts.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < pattern.length; i++) {
    const expected = pattern[i] as string;
    const actual = parts[i] as string;
    if (expected.startsWith(':')) {
      let decoded: string;
      try {
        decoded = decodeURIComponent(actual);
      } catch {
        return null;
      }
      params[expected.slice(1)] = decoded;
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}
