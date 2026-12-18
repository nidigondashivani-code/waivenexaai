import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { AuditLog } from '../src/http/audit.ts';
import type { AlertSource } from '../src/providers/alertmanager.ts';
import type { PipelineSource } from '../src/providers/ci.ts';
import type { LogSource } from '../src/providers/loki.ts';
import { call, FakeOrchestrator, signJwt, startApp, testConfig, TOKENS, validClaims } from './helpers.ts';
import type { Running } from './helpers.ts';

const fakeLogs = (): LogSource & { queries: string[] } => {
  const queries: string[] = [];
  return {
    queries,
    configured: true,
    async query(filter) {
      queries.push(JSON.stringify(filter, (_k, v) => (typeof v === 'bigint' ? 'n' : v)));
      return [{ timestamp: '2026-01-01T00:00:00.000Z', labels: { service: filter.service ?? 'api' }, line: '{}', fields: {} }];
    },
    async queryRaw(logql) {
      queries.push(logql);
      return [
        {
          timestamp: '2026-01-02T00:00:00.000Z',
          labels: { service: 'api' },
          line: '',
          fields: { msg: 'request', status: 403, path: '/x', organizationId: 'o1', authorization: 'secret' },
        },
      ];
    },
  };
};

const fakeAlerts: AlertSource = {
  configured: true,
  async list() {
    return [
      {
        fingerprint: 'f',
        name: 'BruteForce',
        severity: 'critical',
        category: 'security',
        service: 'gateway',
        environment: 'testing',
        state: 'active',
        startsAt: '2026-01-03T00:00:00.000Z',
        summary: 's',
        description: null,
        labels: {},
      },
    ];
  },
  async silence(req) {
    return { silenceId: `sil-${req.createdBy}`, endsAt: 'later' };
  },
};

const fakePipelines: PipelineSource = {
  provider: 'github',
  async list() {
    return [
      { id: '1', provider: 'github', name: 'CI', status: 'succeeded', branch: 'main', commit: 'abc', event: 'push', startedAt: null, finishedAt: null, durationSeconds: 10, url: null },
      { id: '2', provider: 'github', name: 'CI', status: 'failed', branch: 'main', commit: 'def', event: 'push', startedAt: null, finishedAt: null, durationSeconds: 10, url: null },
    ];
  },
  async get(id) {
    return (await this.list(10)).find((r) => r.id === id)!;
  },
};

describe('DevOps API', () => {
  let app: Running;
  let orchestrator: FakeOrchestrator;
  let logs: ReturnType<typeof fakeLogs>;
  let audit: AuditLog;
  let manifestDir: string;

  before(async () => {
    manifestDir = await mkdtemp(join(tmpdir(), 'devops-backups-'));
    await writeFile(
      join(manifestDir, 'b1.json'),
      JSON.stringify({ id: 'postgres-20260101T000000Z', target: 'postgres', startedAt: '2026-01-01T00:00:00Z', finishedAt: '2026-01-01T00:01:00Z', status: 'succeeded', sizeBytes: 10, location: 'remote:x', checksum: 'sha256:1' }),
    );
    orchestrator = new FakeOrchestrator();
    logs = fakeLogs();
    audit = new AuditLog();
    app = await startApp(testConfig({ BACKUP_MANIFEST_DIR: manifestDir, DEVOPS_MAX_BODY_BYTES: '512', DEVOPS_MUTATION_RATE_LIMIT: '15' }), { orchestrator, logs, alerts: fakeAlerts, pipelines: fakePipelines, audit, healthTargets: [] });
  });

  after(async () => {
    await app.close();
    await rm(manifestDir, { recursive: true, force: true });
  });

  it('serves probes without authentication', async () => {
    for (const path of ['/livez', '/readyz', '/healthz']) {
      assert.equal((await fetch(`${app.url}${path}`)).status, 200, path);
    }
    const metrics = await (await fetch(`${app.url}/metrics`)).text();
    assert.match(metrics, /devops_http_requests_total/);
  });

  it('requires authentication for the API', async () => {
    const res = await call(app.url, '/deployments');
    assert.equal(res.status, 401);
    assert.equal(res.error?.code, 'UNAUTHENTICATED');
    assert.equal(res.headers.get('www-authenticate'), 'Bearer');
  });

  it('returns the {data} envelope and echoes a request id', async () => {
    const res = await call(app.url, '/deployments', { token: TOKENS.viewer, headers: { 'x-request-id': 'req-123' } });
    assert.equal(res.status, 200);
    assert.equal(res.data[0].name, 'api');
    assert.equal(res.headers.get('x-request-id'), 'req-123');
  });

  it('accepts API-issued JWTs for allowlisted users', async () => {
    const res = await call(app.url, '/deployments/api/restart', { method: 'POST', token: signJwt(validClaims()) });
    assert.equal(res.status, 202);
    assert.equal(audit.recent(1)[0]?.actor, 'user:ops@example.com');
  });

  it('forbids viewers from mutating and audits the denial', async () => {
    const res = await call(app.url, '/deployments/api/restart', { method: 'POST', token: TOKENS.viewer });
    assert.equal(res.status, 403);
    const record = audit.recent(1)[0];
    assert.equal(record?.result, 'denied');
    assert.equal(record?.action, 'deployment.restart');
  });

  it('lets operators restart and scale, with validation and audit', async () => {
    assert.equal((await call(app.url, '/deployments/api/restart', { method: 'POST', token: TOKENS.operator })).status, 202);
    assert.equal((await call(app.url, '/deployments/api/scale', { method: 'POST', token: TOKENS.operator, body: { replicas: 4 } })).status, 202);
    assert.ok(orchestrator.calls.includes('scale:api:4'));
    const bad = await call(app.url, '/deployments/api/scale', { method: 'POST', token: TOKENS.operator, body: { replicas: 1000 } });
    assert.equal(bad.status, 400);
    const record = audit.recent(1)[0];
    assert.equal(record?.result, 'failure');
    assert.equal(record?.actor, 'token:ops');
  });

  it('maps unsupported operations to 501/503 with codes', async () => {
    const res = await call(app.url, '/deployments/api/rollback', { method: 'POST', token: TOKENS.operator, body: {} });
    assert.equal(res.status, 503);
    assert.equal(res.error?.code, 'ORCHESTRATOR_DISABLED');
  });

  it('rejects oversize bodies, non-JSON bodies and bad JSON', async () => {
    const big = await call(app.url, '/deployments/api/scale', { method: 'POST', token: TOKENS.operator, body: { replicas: 1, pad: 'x'.repeat(2000) } });
    assert.equal(big.status, 413);
    const text = await call(app.url, '/deployments/api/scale', { method: 'POST', token: TOKENS.operator, body: 'replicas=1', headers: { 'content-type': 'text/plain' } });
    assert.equal(text.status, 415);
    const broken = await call(app.url, '/deployments/api/scale', { method: 'POST', token: TOKENS.operator, body: '{"replicas":' });
    assert.equal(broken.status, 400);
  });

  it('restricts /audit to admins', async () => {
    assert.equal((await call(app.url, '/audit', { token: TOKENS.operator })).status, 403);
    const res = await call(app.url, '/audit', { token: TOKENS.admin });
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.data));
  });

  it('rejects unknown metric presets before calling Prometheus', async () => {
    const res = await call(app.url, '/metrics/rm -rf', { token: TOKENS.viewer });
    assert.equal(res.status, 400);
    const unknown = await call(app.url, '/metrics/not_a_preset', { token: TOKENS.viewer });
    assert.equal(unknown.status, 400);
    assert.equal(unknown.error?.code, 'UNKNOWN_PRESET');
  });

  it('lists metric presets', async () => {
    const res = await call(app.url, '/metrics', { token: TOKENS.viewer });
    assert.ok(res.data.some((p: { name: string }) => p.name === 'queue_depth'));
  });

  it('searches logs with validated filters and defaults the environment', async () => {
    const res = await call(app.url, '/logs?service=api&level=error&organizationId=org-1&since=2h&limit=50', { token: TOKENS.viewer });
    assert.equal(res.status, 200);
    const sent = JSON.parse(logs.queries.at(-1)!);
    assert.equal(sent.environment, 'testing');
    assert.equal(sent.organizationId, 'org-1');
    assert.equal(sent.limit, 50);
    assert.equal((await call(app.url, '/logs?since=forever', { token: TOKENS.viewer })).status, 400);
  });

  it('merges security events from logs and alerts, dropping unlisted fields', async () => {
    const res = await call(app.url, '/security/events', { token: TOKENS.viewer });
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.sources, { logs: 'ok', alerts: 'ok' });
    assert.equal(res.data.events[0].source, 'alert');
    const logEvent = res.data.events.find((e: { source: string }) => e.source === 'log');
    assert.equal(logEvent.kind, 'forbidden');
    assert.equal(logEvent.detail.authorization, undefined);
  });

  it('creates alert silences only for admins and records the actor', async () => {
    const body = { matchers: [{ name: 'alertname', value: 'HighLatency' }], durationMinutes: 60, comment: 'maintenance' };
    assert.equal((await call(app.url, '/alerts/silences', { method: 'POST', token: TOKENS.operator, body })).status, 403);
    const res = await call(app.url, '/alerts/silences', { method: 'POST', token: TOKENS.admin, body });
    assert.equal(res.status, 201);
    assert.equal(res.data.silenceId, 'sil-token:root');
    const invalid = await call(app.url, '/alerts/silences', { method: 'POST', token: TOKENS.admin, body: { ...body, matchers: [{ name: 'bad name', value: 'x' }] } });
    assert.equal(invalid.status, 400);
  });

  it('filters pipeline runs by status', async () => {
    const res = await call(app.url, '/pipelines?status=failed', { token: TOKENS.viewer });
    assert.equal(res.data.provider, 'github');
    assert.deepEqual(res.data.runs.map((r: { id: string }) => r.id), ['2']);
  });

  it('lists backups and triggers a backup job', async () => {
    const list = await call(app.url, '/backups', { token: TOKENS.viewer });
    assert.equal(list.data.backups[0].id, 'postgres-20260101T000000Z');
    const res = await call(app.url, '/backups', { method: 'POST', token: TOKENS.operator, body: { target: 'postgres' } });
    assert.equal(res.status, 202);
    assert.ok(orchestrator.calls.some((c) => c.startsWith('job:backup-postgres:')));
    const unknown = await call(app.url, '/backups', { method: 'POST', token: TOKENS.operator, body: { target: 'everything' } });
    assert.equal(unknown.error?.code, 'UNKNOWN_BACKUP_TARGET');
  });

  it('restores only with confirmation, a known id and a matching target', async () => {
    const id = 'postgres-20260101T000000Z';
    const noConfirm = await call(app.url, `/backups/${id}/restore`, { method: 'POST', token: TOKENS.operator, body: { target: 'postgres' } });
    assert.equal(noConfirm.error?.code, 'CONFIRMATION_REQUIRED');
    const mismatch = await call(app.url, `/backups/${id}/restore`, { method: 'POST', token: TOKENS.operator, body: { target: 'redis', confirm: id } });
    assert.equal(mismatch.status, 409);
    const missing = await call(app.url, '/backups/nope/restore', { method: 'POST', token: TOKENS.operator, body: { target: 'postgres', confirm: 'nope' } });
    assert.equal(missing.status, 404);
    const ok = await call(app.url, `/backups/${id}/restore`, { method: 'POST', token: TOKENS.operator, body: { target: 'postgres', confirm: id } });
    assert.equal(ok.status, 202);
    assert.ok(orchestrator.calls.some((c) => c.startsWith('job:restore-template:') && c.includes(id)));
  });

  it('reports cluster health and a partial monitoring overview', async () => {
    const health = await call(app.url, '/cluster/health', { token: TOKENS.viewer });
    assert.equal(health.data.status, 'healthy');
    assert.equal(health.data.deployments.total, 1);
    const overview = await call(app.url, '/monitoring/overview', { token: TOKENS.viewer });
    assert.equal(overview.status, 200);
    assert.equal(overview.data.alerts.critical, 1);
    assert.equal(overview.data.metrics.cpu.error.code, 'PROMETHEUS_NOT_CONFIGURED');
  });

  it('answers 404 and 405 with error envelopes', async () => {
    assert.equal((await call(app.url, '/nope', { token: TOKENS.viewer })).status, 404);
    assert.equal((await call(app.url, '/deployments', { method: 'POST', token: TOKENS.admin })).status, 405);
  });

  it('rate-limits mutations per actor', async () => {
    // Limit is 15 per window; earlier tests used some of the operator's budget already.
    let limited = false;
    for (let i = 0; i < 20 && !limited; i++) {
      const res = await call(app.url, '/deployments/api/restart', { method: 'POST', token: TOKENS.operator });
      if (res.status === 429) {
        limited = true;
        assert.ok(Number(res.headers.get('retry-after')) >= 1);
      }
    }
    assert.ok(limited);
    // Another actor is unaffected.
    assert.equal((await call(app.url, '/deployments/api/restart', { method: 'POST', token: TOKENS.admin })).status, 202);
  });
});

describe('Docker-mode backups', () => {
  it('runs the backup and restore commands inside the backup service', async () => {
    const orchestrator = new FakeOrchestrator('docker');
    const app = await startApp(testConfig(), { orchestrator, healthTargets: [] });
    try {
      assert.equal((await call(app.url, '/backups', { method: 'POST', token: TOKENS.operator, body: { target: 'files' } })).status, 202);
      assert.equal((await call(app.url, '/backups/files-1/restore', { method: 'POST', token: TOKENS.operator, body: { target: 'files', confirm: 'files-1' } })).status, 202);
      assert.deepEqual(orchestrator.calls, ['exec:backup:/usr/local/bin/secrets-env /opt/wavenexa/backup/entrypoint.sh run files', 'exec:backup:/usr/local/bin/secrets-env /opt/wavenexa/backup/entrypoint.sh restore files files-1']);
    } finally {
      await app.close();
    }
  });
});
