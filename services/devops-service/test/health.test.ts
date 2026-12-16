import assert from 'node:assert/strict';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { describe, it } from 'node:test';
import { ConfigError } from '../src/config.ts';
import { Autohealer, renderMetrics } from '../src/health-monitor.ts';
import { parseHealthTargets, probe } from '../src/health/targets.ts';
import type { ContainerSummary } from '../src/providers/orchestrator.ts';
import { fakeUpstream, json } from './helpers.ts';

describe('HEALTH_TARGETS parser', () => {
  it('parses http, https and tcp targets', () => {
    const targets = parseHealthTargets('api=http://api:4000/api/v1/health, web=https://web/robots.txt,\npostgres=tcp://postgres:5432');
    assert.deepEqual(
      targets.map((t) => [t.name, t.protocol, t.host, t.port]),
      [
        ['api', 'http', 'api', 4000],
        ['web', 'https', 'web', 443],
        ['postgres', 'tcp', 'postgres', 5432],
      ],
    );
  });

  it('accepts an empty list', () => {
    assert.deepEqual(parseHealthTargets(''), []);
  });

  it('rejects malformed entries, duplicates, credentials and unsupported schemes', () => {
    for (const bad of ['api', '=http://x', 'api=notaurl', 'a=http://x,a=http://y', 'db=http://user:pw@db:1/', 'x=ftp://x:21', 'r=tcp://redis', 'bad name=http://x']) {
      assert.throws(() => parseHealthTargets(bad), ConfigError, bad);
    }
  });
});

describe('probes', () => {
  it('marks 2xx up and 5xx down', async () => {
    const up = await fakeUpstream((req, _b, res) => json(res, req.url === '/ok' ? 200 : 503, {}));
    try {
      const [ok] = parseHealthTargets(`ok=${up.url}/ok`);
      const [bad] = parseHealthTargets(`bad=${up.url}/bad`);
      assert.equal((await probe(ok!, 1000)).status, 'up');
      const failed = await probe(bad!, 1000);
      assert.equal(failed.status, 'down');
      assert.equal(failed.statusCode, 503);
    } finally {
      await up.close();
    }
  });

  it('probes TCP ports', async () => {
    const server = createServer((s) => s.end());
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const port = (server.address() as AddressInfo).port;
    try {
      const [t] = parseHealthTargets(`db=tcp://127.0.0.1:${port}`);
      assert.equal((await probe(t!, 1000)).status, 'up');
    } finally {
      server.close();
    }
    const [closed] = parseHealthTargets(`db=tcp://127.0.0.1:${port}`);
    assert.equal((await probe(closed!, 1000)).status, 'down');
  });
});

describe('health monitor', () => {
  it('renders Prometheus metrics', () => {
    const text = renderMetrics(
      {
        results: [
          { name: 'api', target: 'x', status: 'up', latencyMs: 12, checkedAt: '' },
          { name: 'ollama-qwen', target: 'y', status: 'down', latencyMs: 3000, checkedAt: '' },
        ],
        lastRunAt: 'now',
        runs: 4,
      },
      'staging',
    );
    assert.match(text, /wavenexa_service_up\{service="api",environment="staging"\} 1/);
    assert.match(text, /wavenexa_service_up\{service="ollama-qwen",environment="staging"\} 0/);
    assert.match(text, /wavenexa_service_probe_duration_seconds\{service="ollama-qwen",environment="staging"\} 3\.000/);
    assert.match(text, /wavenexa_health_monitor_runs_total 4/);
  });

  it('autoheals only after the threshold and never excluded services', async () => {
    const container = (id: string, service: string, health: ContainerSummary['health']): ContainerSummary => ({
      id,
      name: id,
      service,
      pod: null,
      image: 'x',
      state: 'running',
      health,
      ready: health === 'healthy',
      restartCount: 0,
      startedAt: null,
    });
    let list = [container('a', 'api', 'unhealthy'), container('p', 'postgres', 'unhealthy')];
    const restarted: string[] = [];
    const healer = new Autohealer(
      {
        listContainers: async () => list,
        restartContainer: async (id: string) => {
          restarted.push(id);
          return { accepted: true, name: id, detail: '' };
        },
      },
      2,
      ['postgres'],
    );
    assert.deepEqual(await healer.run(), []);
    assert.deepEqual(await healer.run(), ['a']);
    assert.deepEqual(restarted, ['a']);
    list = [container('a', 'api', 'healthy')];
    assert.deepEqual(await healer.run(), []);
  });
});
