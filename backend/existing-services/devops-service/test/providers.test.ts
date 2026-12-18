import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { HttpError } from '../src/http/errors.ts';
import { AlertmanagerClient } from '../src/providers/alertmanager.ts';
import { createPipelineSource, normalizeAzure, normalizeGithub, normalizeGitlab, normalizeJenkins } from '../src/providers/ci.ts';
import { demuxDockerStream, DockerOrchestrator } from '../src/providers/docker.ts';
import { KubernetesOrchestrator } from '../src/providers/kubernetes.ts';
import { buildLogQuery, LokiClient } from '../src/providers/loki.ts';
import { parseDuration, PrometheusClient } from '../src/providers/prometheus.ts';
import { parseManifest } from '../src/modules/backups.ts';
import { securityEventsQuery } from '../src/modules/security.ts';
import { fakeUpstream, json } from './helpers.ts';

const k8sConfig = (apiUrl: string) => ({ apiUrl, namespace: 'wavenexa-testing', tokenPath: '/nonexistent/token', caPath: '/nonexistent/ca', namespacePath: '/nonexistent/ns' });

const deployment = {
  metadata: { name: 'api', uid: 'dep-uid', labels: { 'app.kubernetes.io/component': 'backend', 'wavenexa.ai/tier': 'app' }, annotations: { 'deployment.kubernetes.io/revision': '3' } },
  spec: { replicas: 2, selector: { matchLabels: { 'app.kubernetes.io/name': 'api' } }, template: { spec: { containers: [{ name: 'api', image: 'wavenexa/api:3' }] } } },
  status: { replicas: 2, readyReplicas: 1, availableReplicas: 1, updatedReplicas: 2 },
};
const rs = (revision: number, image: string, owner = 'dep-uid') => ({
  metadata: { name: `api-${revision}`, annotations: { 'deployment.kubernetes.io/revision': String(revision) }, ownerReferences: [{ kind: 'Deployment', name: 'api', uid: owner }] },
  spec: { replicas: 0, template: { metadata: { labels: { 'app.kubernetes.io/name': 'api', 'pod-template-hash': `h${revision}` } }, spec: { containers: [{ name: 'api', image }] } } },
});

describe('Kubernetes adapter', () => {
  it('summarizes deployments and statefulsets in the configured namespace', async () => {
    const k8s = await fakeUpstream((req, _b, res) => {
      if (req.url?.includes('/deployments')) return json(res, 200, { items: [deployment] });
      if (req.url?.includes('/statefulsets')) return json(res, 200, { items: [{ ...deployment, metadata: { ...deployment.metadata, name: 'postgres' }, spec: { ...deployment.spec, replicas: 1 }, status: { readyReplicas: 1, updatedReplicas: 1 } }] });
      json(res, 404, {});
    });
    try {
      const list = await new KubernetesOrchestrator(k8sConfig(k8s.url), 2000).listDeployments();
      assert.equal(k8s.requests[0]?.url, '/apis/apps/v1/namespaces/wavenexa-testing/deployments');
      assert.deepEqual(
        list.map((d) => [d.name, d.kind, d.status]),
        [
          ['api', 'Deployment', 'degraded'],
          ['postgres', 'StatefulSet', 'available'],
        ],
      );
      assert.equal(list[0]?.tier, 'app');
    } finally {
      await k8s.close();
    }
  });

  it('restarts with a strategic-merge patch of the restartedAt annotation', async () => {
    const k8s = await fakeUpstream((_req, _b, res) => json(res, 200, deployment));
    try {
      await new KubernetesOrchestrator(k8sConfig(k8s.url), 2000).restartDeployment('api');
      const patch = k8s.requests[0]!;
      assert.equal(patch.method, 'PATCH');
      assert.equal(patch.headers['content-type'], 'application/strategic-merge-patch+json');
      assert.ok(JSON.parse(patch.body).spec.template.metadata.annotations['kubectl.kubernetes.io/restartedAt']);
    } finally {
      await k8s.close();
    }
  });

  it('scales through the scale subresource', async () => {
    const k8s = await fakeUpstream((req, _b, res) => (req.url?.includes('horizontalpodautoscalers') || req.url?.includes('scaledobjects') ? json(res, 200, { items: [] }) : json(res, 200, {})));
    try {
      await new KubernetesOrchestrator(k8sConfig(k8s.url), 2000).scaleDeployment('api', 5);
      const patch = k8s.requests[0]!;
      assert.equal(patch.url, '/apis/apps/v1/namespaces/wavenexa-testing/deployments/api/scale');
      assert.deepEqual(JSON.parse(patch.body), { spec: { replicas: 5 } });
    } finally {
      await k8s.close();
    }
  });

  it('rolls back to the previous ReplicaSet template, like kubectl rollout undo', async () => {
    const k8s = await fakeUpstream((req, _b, res) => {
      if (req.method === 'PATCH') return json(res, 200, {});
      if (req.url?.includes('/replicasets')) return json(res, 200, { items: [rs(1, 'wavenexa/api:1'), rs(3, 'wavenexa/api:3'), rs(2, 'wavenexa/api:2'), rs(9, 'other', 'other-uid')] });
      json(res, 200, deployment);
    });
    try {
      const result = await new KubernetesOrchestrator(k8sConfig(k8s.url), 2000).rollbackDeployment('api');
      assert.equal(result.toRevision, 2);
      const patch = k8s.requests.find((r) => r.method === 'PATCH')!;
      assert.equal(patch.headers['content-type'], 'application/json-patch+json');
      const [op] = JSON.parse(patch.body);
      assert.equal(op.path, '/spec/template');
      assert.equal(op.value.spec.containers[0].image, 'wavenexa/api:2');
      assert.equal(op.value.metadata.labels['pod-template-hash'], undefined);
    } finally {
      await k8s.close();
    }
  });

  it('refuses a rollback to an unknown revision', async () => {
    const k8s = await fakeUpstream((req, _b, res) => (req.url?.includes('/replicasets') ? json(res, 200, { items: [rs(3, 'x')] }) : json(res, 200, deployment)));
    try {
      await assert.rejects(new KubernetesOrchestrator(k8sConfig(k8s.url), 2000).rollbackDeployment('api', 7), (err: unknown) => err instanceof HttpError && err.code === 'REVISION_NOT_FOUND');
      await assert.rejects(new KubernetesOrchestrator(k8sConfig(k8s.url), 2000).rollbackDeployment('api'), (err: unknown) => err instanceof HttpError && err.code === 'NO_PREVIOUS_REVISION');
    } finally {
      await k8s.close();
    }
  });

  it('creates a Job from a CronJob with extra env', async () => {
    const cronJob = {
      metadata: { name: 'restore-template', uid: 'cj-uid' },
      spec: { schedule: '0 0 31 2 *', suspend: true, jobTemplate: { metadata: { labels: { 'app.kubernetes.io/component': 'backup' } }, spec: { template: { spec: { containers: [{ name: 'restore', image: 'b', env: [{ name: 'RESTORE_TARGET', value: 'old' }] }] } } } } },
    };
    const k8s = await fakeUpstream((req, _b, res) => (req.method === 'POST' ? json(res, 201, {}) : json(res, 200, cronJob)));
    try {
      const result = await new KubernetesOrchestrator(k8sConfig(k8s.url), 2000).runJobFromCronJob('restore-template', { RESTORE_TARGET: 'database', RESTORE_BACKUP_ID: 'b1' }, { 'wavenexa.ai/restore-target': 'database' });
      const post = k8s.requests.find((r) => r.method === 'POST')!;
      assert.equal(post.url, '/apis/batch/v1/namespaces/wavenexa-testing/jobs');
      const job = JSON.parse(post.body);
      assert.equal(job.metadata.name, result.name);
      assert.ok(job.metadata.name.length <= 63);
      assert.equal(job.metadata.ownerReferences[0].uid, 'cj-uid');
      assert.equal(job.metadata.labels['app.kubernetes.io/component'], 'backup');
      assert.deepEqual(job.spec.template.spec.containers[0].env, [
        { name: 'RESTORE_TARGET', value: 'database' },
        { name: 'RESTORE_BACKUP_ID', value: 'b1' },
      ]);
    } finally {
      await k8s.close();
    }
  });

  it('maps upstream failures to codes without leaking bodies', async () => {
    const k8s = await fakeUpstream((_req, _b, res) => json(res, 403, { message: 'serviceaccount secret details' }));
    try {
      await assert.rejects(new KubernetesOrchestrator(k8sConfig(k8s.url), 2000).listPods(), (err: unknown) => {
        assert.ok(err instanceof HttpError);
        assert.equal(err.status, 502);
        assert.equal(err.code, 'KUBERNETES_ERROR');
        assert.ok(!err.message.includes('secret'));
        return true;
      });
    } finally {
      await k8s.close();
    }
  });

  it('reports an unreachable API server as 503', async () => {
    await assert.rejects(new KubernetesOrchestrator(k8sConfig('http://127.0.0.1:1'), 500).listPods(), (err: unknown) => err instanceof HttpError && err.status === 503);
  });
});

describe('Docker adapter', () => {
  const container = (id: string, service: string, status: string, state = 'running') => ({
    Id: `${id}0000000000000000`,
    Names: [`/wavenexa-${service}-${id}`],
    Image: `wavenexa/${service}:1`,
    State: state,
    Status: status,
    Created: 1_700_000_000,
    Labels: { 'com.docker.compose.service': service, 'com.docker.compose.project': 'wavenexa' },
  });

  it('groups compose services into deployments and filters by project', async () => {
    const docker = await fakeUpstream((_req, _b, res) =>
      json(res, 200, [container('a', 'api', 'Up 1 minute (healthy)'), container('b', 'api', 'Up 1 minute (unhealthy)'), container('c', 'migrate', 'Exited (0)', 'exited')]),
    );
    try {
      const list = await new DockerOrchestrator({ host: docker.url.replace('http://', 'tcp://'), project: 'wavenexa' }, 2000).listDeployments();
      assert.match(decodeURIComponent(docker.requests[0]!.url), /com\.docker\.compose\.project=wavenexa/);
      assert.deepEqual(
        list.map((d) => [d.name, d.desiredReplicas, d.readyReplicas, d.status]),
        [
          ['api', 2, 1, 'degraded'],
          ['migrate', 1, 0, 'scaled-down'],
        ],
      );
    } finally {
      await docker.close();
    }
  });

  it('runs detached exec in the backup service', async () => {
    const docker = await fakeUpstream((req, _b, res) => {
      if (req.url?.startsWith('/containers/json')) return json(res, 200, [container('k', 'backup', 'Up 1 hour')]);
      if (req.url?.endsWith('/exec')) return json(res, 201, { Id: 'exec123456789' });
      res.writeHead(200);
      res.end();
    });
    try {
      const result = await new DockerOrchestrator({ host: docker.url.replace('http://', 'tcp://'), project: '' }, 2000).execInService('backup', ['/usr/local/bin/backup.sh', 'database']);
      assert.equal(result.accepted, true);
      const create = docker.requests.find((r) => r.url.endsWith('/exec'))!;
      assert.deepEqual(JSON.parse(create.body).Cmd, ['/usr/local/bin/backup.sh', 'database']);
      assert.deepEqual(JSON.parse(docker.requests.at(-1)!.body), { Detach: true, Tty: false });
    } finally {
      await docker.close();
    }
  });

  it('rejects rollback and scale with stable codes', async () => {
    const d = new DockerOrchestrator({ host: 'tcp://127.0.0.1:1', project: '' }, 200);
    await assert.rejects(d.rollbackDeployment(), (err: unknown) => err instanceof HttpError && err.status === 501 && err.code === 'ROLLBACK_NOT_SUPPORTED');
    await assert.rejects(d.scaleDeployment(), (err: unknown) => err instanceof HttpError && err.code === 'SCALE_NOT_SUPPORTED');
  });

  it('demultiplexes log frames', () => {
    const frame = (stream: number, text: string) => {
      const payload = Buffer.from(text);
      const header = Buffer.alloc(8);
      header[0] = stream;
      header.writeUInt32BE(payload.length, 4);
      return Buffer.concat([header, payload]);
    };
    assert.equal(demuxDockerStream(Buffer.concat([frame(1, 'out\n'), frame(2, 'err\n')])), 'out\nerr\n');
    assert.equal(demuxDockerStream(Buffer.from('plain tty output')), 'plain tty output');
  });
});

describe('Prometheus client', () => {
  it('runs preset queries and parses samples', async () => {
    const prom = await fakeUpstream((_req, _b, res) => json(res, 200, { status: 'success', data: { resultType: 'vector', result: [{ metric: { queue: 'knowledge_index' }, value: [1, '42'] }] } }));
    try {
      const result = await new PrometheusClient(prom.url, 2000, { queue_depth: 'custom_query' }).instant('queue_depth');
      assert.deepEqual(result.samples, [{ labels: { queue: 'knowledge_index' }, value: 42 }]);
      assert.equal(new URL(prom.requests[0]!.url, 'http://x').searchParams.get('query'), 'custom_query');
    } finally {
      await prom.close();
    }
  });

  it('parses durations', () => {
    assert.equal(parseDuration('15m'), 900);
    assert.equal(parseDuration('7d'), 604800);
    assert.throws(() => parseDuration('1w'), HttpError);
  });
});

describe('Loki client', () => {
  it('builds LogQL from validated filters', () => {
    assert.equal(buildLogQuery({ service: 'api', level: 'error', environment: 'production', organizationId: 'org-1' }), '{service="api", level="error", environment="production"} | organization_id="org-1"');
    assert.equal(buildLogQuery({}), '{service=~".+"}');
    assert.equal(buildLogQuery({ contains: 'say "hi" \\o/' }), '{service=~".+"} |= "say \\"hi\\" \\\\o/"');
  });

  it('rejects LogQL injection through label filters', () => {
    assert.throws(() => buildLogQuery({ service: 'api"} or {job=~".+' }), HttpError);
    assert.throws(() => buildLogQuery({ organizationId: 'x" or "1' }), HttpError);
  });

  it('builds the security events query for an environment', () => {
    assert.match(securityEventsQuery('staging'), /^\{service=~"\.\+", environment="staging"\} \|~ `/);
  });

  it('flattens streams newest first and parses JSON lines', async () => {
    const loki = await fakeUpstream((_req, _b, res) =>
      json(res, 200, {
        status: 'success',
        data: {
          resultType: 'streams',
          result: [
            { stream: { service: 'api' }, values: [['1700000000000000000', '{"level":"error","msg":"boom"}']] },
            { stream: { service: 'web' }, values: [['1700000001000000000', 'plain line']] },
          ],
        },
      }),
    );
    try {
      const entries = await new LokiClient(loki.url, 'tenant-a', 2000).query({ service: 'api', startNs: 1n, endNs: 2n, limit: 10 });
      assert.equal(loki.requests[0]!.headers['x-scope-orgid'], 'tenant-a');
      assert.deepEqual(entries.map((e) => e.labels.service), ['web', 'api']);
      assert.equal(entries[1]?.fields?.msg, 'boom');
      assert.equal(entries[0]?.fields, null);
    } finally {
      await loki.close();
    }
  });
});

describe('Alertmanager client', () => {
  it('lists alerts with label filters and creates silences', async () => {
    const am = await fakeUpstream((req, _b, res) =>
      req.method === 'POST'
        ? json(res, 200, { silenceID: 'sil-1' })
        : json(res, 200, [{ fingerprint: 'f1', labels: { alertname: 'HighErrorRate', severity: 'critical', service: 'api' }, annotations: { summary: 'Errors' }, startsAt: '2026-01-01T00:00:00Z', status: { state: 'active' } }]),
    );
    try {
      const client = new AlertmanagerClient(am.url, 2000);
      const alerts = await client.list({ labels: { severity: 'critical' } });
      assert.equal(alerts[0]?.name, 'HighErrorRate');
      assert.ok(decodeURIComponent(am.requests[0]!.url).includes('filter=severity="critical"'));
      const silence = await client.silence({ matchers: [{ name: 'alertname', value: 'HighErrorRate' }], durationMinutes: 30, comment: 'deploy', createdBy: 'token:ops' });
      assert.equal(silence.silenceId, 'sil-1');
      const body = JSON.parse(am.requests[1]!.body);
      assert.equal(body.createdBy, 'token:ops');
      assert.equal(body.matchers[0].isEqual, true);
    } finally {
      await am.close();
    }
  });
});

describe('CI providers', () => {
  it('normalizes run status across providers', () => {
    assert.equal(normalizeGithub({ id: 1, name: 'CI', status: 'completed', conclusion: 'success', head_branch: 'main', head_sha: 'a', event: 'push', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:05:00Z', html_url: 'u' }).durationSeconds, 300);
    assert.equal(normalizeGithub({ id: 1, name: 'CI', status: 'in_progress', conclusion: null, head_branch: 'main', head_sha: 'a', event: 'push', created_at: '', updated_at: '', html_url: 'u' }).status, 'running');
    assert.equal(normalizeGitlab({ id: 2, status: 'canceled', ref: 'main', sha: 'b', created_at: '2026-01-01T00:00:00Z', web_url: 'u' }).status, 'cancelled');
    assert.equal(normalizeAzure({ id: 3, buildNumber: '20260101.1', status: 'completed', result: 'partiallySucceeded', sourceBranch: 'refs/heads/main' }).branch, 'main');
    assert.equal(normalizeAzure({ id: 3, buildNumber: '1', status: 'inProgress' }).status, 'running');
    assert.equal(normalizeJenkins({ number: 4, result: 'UNSTABLE', building: false, timestamp: 0, duration: 1000, url: 'u' }).status, 'failed');
    assert.equal(normalizeJenkins({ number: 5, result: null, building: true, timestamp: 0, duration: 0, url: 'u' }).status, 'running');
  });

  it('calls the GitHub API with a token and the repository', async () => {
    const gh = await fakeUpstream((_req, _b, res) => json(res, 200, { workflow_runs: [] }));
    try {
      const source = createPipelineSource({ provider: 'github', apiUrl: gh.url, repository: 'acme/wavenexa', username: '', token: 'ghp_x', workflow: 'ci.yml' }, 2000);
      await source.list(5);
      assert.equal(gh.requests[0]!.url, '/repos/acme/wavenexa/actions/workflows/ci.yml/runs?per_page=5');
      assert.equal(gh.requests[0]!.headers.authorization, 'Bearer ghp_x');
    } finally {
      await gh.close();
    }
  });

  it('reports CI_NOT_CONFIGURED when no provider is set', async () => {
    const source = createPipelineSource({ provider: 'none', apiUrl: '', repository: '', username: '', token: '', workflow: '' }, 2000);
    await assert.rejects(source.list(5), (err: unknown) => err instanceof HttpError && err.code === 'CI_NOT_CONFIGURED');
  });
});

describe('backup manifests', () => {
  it('accepts the documented shape and rejects anything else', () => {
    assert.deepEqual(parseManifest({ id: 'db-1', target: 'database', startedAt: 's', finishedAt: 'f', status: 'succeeded', sizeBytes: 5, location: 'l', checksum: 'c' }), {
      id: 'db-1',
      target: 'database',
      startedAt: 's',
      finishedAt: 'f',
      status: 'succeeded',
      sizeBytes: 5,
      location: 'l',
      checksum: 'c',
    });
    assert.equal(parseManifest({ id: '../etc', target: 'x', startedAt: 's', status: 'ok' }), null);
    assert.equal(parseManifest('nope'), null);
  });
});
