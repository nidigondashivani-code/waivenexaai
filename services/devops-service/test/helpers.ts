import { createHash, createHmac } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApp } from '../src/app.ts';
import type { Services } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import type { Config } from '../src/config.ts';
import { createHttpServer } from '../src/http/server.ts';
import { configureLogger } from '../src/log.ts';
import { NoOrchestrator } from '../src/providers/orchestrator.ts';
import type { ActionResult, DeploymentSummary } from '../src/providers/orchestrator.ts';

// Keep test output readable: only errors from the service.
configureLogger('error', {});

export const TOKENS = { viewer: 'viewer-token-0123456789', operator: 'operator-token-0123456789', admin: 'admin-token-0123456789' };
export const JWT_SECRET = 'test-jwt-secret-with-at-least-32-characters!';
export const sha = (v: string) => createHash('sha256').update(v).digest('hex');

export function testConfig(env: Record<string, string> = {}): Config {
  return loadConfig({
    APP_ENV: 'testing',
    DEVOPS_API_TOKENS: `viewer:viewer:${sha(TOKENS.viewer)},operator:ops:${sha(TOKENS.operator)},admin:root:${sha(TOKENS.admin)}`,
    DEVOPS_JWT_SECRET: JWT_SECRET,
    DEVOPS_OPERATOR_EMAILS: 'ops@example.com',
    DEVOPS_VIEWER_EMAILS: 'viewer@example.com',
    DEVOPS_MUTATION_RATE_LIMIT: '5',
    ...env,
  });
}

export function signJwt(payload: Record<string, unknown>, secret = JWT_SECRET, alg = 'HS256'): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = enc({ alg, typ: 'JWT' });
  const body = enc(payload);
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

export const validClaims = (extra: Record<string, unknown> = {}) => ({
  sub: 'u1',
  sid: 's1',
  email: 'ops@example.com',
  iss: 'wavenexa-auth',
  aud: 'wavenexa-api',
  exp: Math.floor(Date.now() / 1000) + 600,
  ...extra,
});

/** Records calls; returns canned deployments. */
export class FakeOrchestrator extends NoOrchestrator {
  constructor(kind: 'kubernetes' | 'docker' = 'kubernetes') {
    super();
    // NoOrchestrator's kind is a literal 'none'; the fake impersonates a real runtime.
    Object.defineProperty(this, 'kind', { value: kind });
  }
  calls: string[] = [];
  deployments: DeploymentSummary[] = [
    {
      name: 'api',
      kind: 'Deployment',
      component: 'backend',
      tier: 'app',
      desiredReplicas: 2,
      readyReplicas: 2,
      availableReplicas: 2,
      updatedReplicas: 2,
      images: ['wavenexa/api:1.0.0'],
      revision: '3',
      status: 'available',
      createdAt: null,
      conditions: [],
    },
  ];
  override async ping() {
    return { ok: true, detail: 'fake' };
  }
  override async listDeployments() {
    return this.deployments;
  }
  override async listCronJobs() {
    return [];
  }
  override async listJobs() {
    return [];
  }
  override async restartDeployment(name: string): Promise<ActionResult> {
    this.calls.push(`restart:${name}`);
    return { accepted: true, name, detail: 'restarted' };
  }
  override async scaleDeployment(name: string, replicas: number): Promise<ActionResult> {
    this.calls.push(`scale:${name}:${replicas}`);
    return { accepted: true, name, detail: 'scaled' };
  }
  override async execInService(service: string, command: string[]): Promise<ActionResult> {
    this.calls.push(`exec:${service}:${command.join(' ')}`);
    return { accepted: true, name: service, detail: 'exec' };
  }
  override async runJobFromCronJob(cronJob: string, env: Record<string, string>): Promise<ActionResult> {
    this.calls.push(`job:${cronJob}:${JSON.stringify(env)}`);
    return { accepted: true, name: `${cronJob}-m-x`, detail: 'job' };
  }
}

export interface Running {
  url: string;
  services: Services;
  close(): Promise<void>;
}

export async function startApp(config: Config, overrides: Partial<Services> = {}): Promise<Running> {
  const app = createApp(config, overrides);
  const { server } = createHttpServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    services: app.services,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

export async function call(base: string, path: string, init: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
  const res = await fetch(`${base}/api/v1/devops${path}`, {
    method: init.method ?? 'GET',
    headers: {
      ...(init.token ? { authorization: `Bearer ${init.token}` } : {}),
      ...(init.body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...init.headers,
    },
    body: init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body),
  });
  const json = (await res.json()) as { data?: any; error?: { code: string; message: string } };
  return { status: res.status, headers: res.headers, ...json };
}

/** A throwaway HTTP server standing in for Kubernetes, Docker, Prometheus... */
export interface FakeUpstream {
  url: string;
  requests: { method: string; url: string; headers: IncomingMessage['headers']; body: string }[];
  close(): Promise<void>;
}

export async function fakeUpstream(handler: (req: IncomingMessage, body: string, res: ServerResponse) => void): Promise<FakeUpstream> {
  const requests: FakeUpstream['requests'] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      requests.push({ method: req.method ?? 'GET', url: req.url ?? '/', headers: req.headers, body });
      handler(req, body, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}`, requests, close: () => new Promise((resolve) => server.close(() => resolve())) };
}

export function json(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
}
