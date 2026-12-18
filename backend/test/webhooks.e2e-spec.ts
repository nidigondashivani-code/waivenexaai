import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import type { FoundationApp } from './support/foundation-app.js';
import { WebhookWorker } from '../src/modules/developer/webhooks/services/webhook-dispatcher.service.js';
import { WebhookDeliveryService, backoffSeconds } from '../src/modules/developer/webhooks/services/webhook-delivery.service.js';
import { verifySignature } from '../src/modules/developer/webhooks/services/utils/webhook-signature.js';
import { assertSafeWebhookUrl, isBlockedAddress } from '../src/modules/developer/webhooks/services/utils/webhook-url.js';

interface Captured {
  url: string;
  headers: Record<string, string>;
  body: string;
}

/**
 * Webhooks end to end with a stubbed `fetch`: CRUD + validation, secret shown once and encrypted,
 * fan-out of domain events, HMAC signatures, retries with backoff, auto-disable, test sends,
 * delivery logs, redelivery, RBAC, audit/activity, and the SSRF guard.
 */
describe('Webhooks (e2e, in-memory Prisma, stubbed fetch)', () => {
  let f: FoundationApp;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  const realFetch = globalThis.fetch;
  const sent: Captured[] = [];
  let respond: (c: Captured) => Response | Promise<Response> = () => new Response('ok', { status: 200 });
  let webhookId = '';
  let secret = '';

  /** Waits until event handlers (dispatcher → delivery → DB updates) have settled. */
  const settle = async () => {
    for (let i = 0; i < 10; i++) await f.flush();
  };

  beforeAll(async () => {
    process.env.WEBHOOK_ALLOW_PRIVATE_URLS = 'true';
    process.env.WEBHOOK_DISABLE_AFTER_FAILURES = '3';
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const c: Captured = {
        url: String(input),
        headers: Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>)),
        body: String(init?.body ?? ''),
      };
      sent.push(c);
      return respond(c);
    }) as typeof fetch;
    // Configuration is validated when AppModule is first imported, so import it after setting env.
    const { createFoundationApp } = await import('./support/foundation-app.js');
    f = await createFoundationApp();
    manager = await f.member('manager@example.com', 'MANAGER');
    viewer = await f.member('viewer@example.com', 'VIEWER');
  });

  afterEach(() => {
    respond = () => new Response('ok', { status: 200 });
  });

  afterAll(async () => {
    globalThis.fetch = realFetch;
    delete process.env.WEBHOOK_ALLOW_PRIVATE_URLS;
    delete process.env.WEBHOOK_DISABLE_AFTER_FAILURES;
    await f?.close();
  });

  it('lists subscribable events grouped by domain (no account-level auth events)', async () => {
    const res = await f.http.get(`${f.base}/webhooks/events`).set(f.as(manager.token)).expect(200);
    const types = res.body.groups.flatMap((g: { events: { type: string }[] }) => g.events.map((e) => e.type));
    expect(types).toEqual(expect.arrayContaining(['department.created', 'user.invited', 'webhook.test']));
    expect(types).not.toContain('auth.login');
    expect(res.body.signature.header).toBe('X-WaiveNexa-Signature');
  });

  it('creates an endpoint: secret returned once, stored encrypted', async () => {
    const res = await f.http
      .post(`${f.base}/webhooks`)
      .set(f.as(f.owner.token))
      .send({
        url: 'https://hooks.example.com/waivenexa',
        description: 'CRM sync',
        events: ['department.created', 'department.deleted'],
        maxAttempts: 3,
        backoff: 'LINEAR',
        backoffBaseSeconds: 10,
        timeoutMs: 5000,
        headers: { 'X-Team': 'growth' },
      })
      .expect(201);
    expect(res.body.secret).toMatch(/^whsec_/);
    expect(res.body.webhook).toMatchObject({
      url: 'https://hooks.example.com/waivenexa',
      events: ['department.created', 'department.deleted'],
      status: 'ACTIVE',
      secretPrefix: res.body.secret.slice(0, 12),
      maxAttempts: 3,
      backoff: 'LINEAR',
      headers: { 'X-Team': 'growth' },
    });
    webhookId = res.body.webhook.id;
    secret = res.body.secret;
    const row = f.db.tables.webhook.find((w) => w.id === webhookId)!;
    expect(row.secretEnc).not.toContain(secret);
    expect(row.secretEnc.startsWith('v1.')).toBe(true);

    const detail = await f.http.get(`${f.base}/webhooks/${webhookId}`).set(f.as(manager.token)).expect(200);
    expect(JSON.stringify(detail.body)).not.toContain(secret);
    expect(detail.body.stats).toMatchObject({ succeeded: 0, failed: 0 });
  });

  it('validates URL, events and headers', async () => {
    const post = (body: Record<string, unknown>) => f.http.post(`${f.base}/webhooks`).set(f.as(f.owner.token)).send(body);
    await post({ url: 'not a url', events: ['*'] }).expect(400).expect(({ body }) => expect(body.code).toBe('WEBHOOK_URL_INVALID'));
    await post({ url: 'ftp://example.com/x', events: ['*'] }).expect(400);
    await post({ url: 'https://user:pw@example.com/x', events: ['*'] }).expect(400);
    await post({ url: 'https://example.com/x', events: ['made.up'] }).expect(400).expect(({ body }) => expect(body.code).toBe('WEBHOOK_EVENT_UNKNOWN'));
    await post({ url: 'https://example.com/x', events: ['auth.login'] }).expect(400);
    await post({ url: 'https://example.com/x', events: [] }).expect(400);
    await post({ url: 'https://example.com/x', events: ['*'], headers: { 'X-WaiveNexa-Event': 'spoof' } })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('WEBHOOK_HEADERS_INVALID'));
    await post({ url: 'https://example.com/x', events: ['*'], headers: { 'Bad Header': 'x' } }).expect(400);
    await post({ url: 'https://example.com/x', events: ['*'], timeoutMs: 120000 }).expect(400);
    const wildcard = await post({ url: 'https://example.com/all', events: ['user.invited', '*'] }).expect(201);
    expect(wildcard.body.webhook.events).toEqual(['*']);
    await f.http.delete(`${f.base}/webhooks/${wildcard.body.webhook.id}`).set(f.as(f.owner.token)).expect(200);
  });

  it('enforces permissions', async () => {
    await f.http.get(`${f.base}/webhooks`).set(f.as(manager.token)).expect(200);
    await f.http.get(`${f.base}/webhooks`).set(f.as(viewer.token)).expect(403);
    await f.http.post(`${f.base}/webhooks`).set(f.as(manager.token)).send({ url: 'https://example.com/x', events: ['*'] }).expect(403);
    await f.http.post(`${f.base}/webhooks/${webhookId}/test`).set(f.as(manager.token)).send({}).expect(403);
    await f.http.delete(`${f.base}/webhooks/${webhookId}`).set(f.as(manager.token)).expect(403);
  });

  it('delivers subscribed domain events, signed, with event and delivery headers', async () => {
    sent.length = 0;
    const dept = await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name: 'Support' }).expect(201);
    await f.http.patch(`${f.base}/departments/${dept.body.id}`).set(f.as(f.owner.token)).send({ description: 'x' }).expect(200); // not subscribed
    await settle();
    expect(sent).toHaveLength(1);
    const req = sent[0]!;
    expect(req.url).toBe('https://hooks.example.com/waivenexa');
    expect(req.headers['X-WaiveNexa-Event']).toBe('department.created');
    expect(req.headers['X-Team']).toBe('growth');
    expect(req.headers['Content-Type']).toBe('application/json');
    expect(verifySignature(secret, req.body, req.headers['X-WaiveNexa-Signature']!)).toBe(true);
    expect(verifySignature(secret, req.body + ' ', req.headers['X-WaiveNexa-Signature']!)).toBe(false);
    expect(verifySignature('whsec_wrong', req.body, req.headers['X-WaiveNexa-Signature']!)).toBe(false);
    const payload = JSON.parse(req.body);
    expect(payload).toMatchObject({
      type: 'department.created',
      organizationId: f.orgId,
      data: { id: dept.body.id, name: 'Support' },
      actor: { type: 'user', id: f.owner.userId },
    });
    expect(payload.data).not.toHaveProperty('__target');

    const delivery = f.db.tables.webhookDelivery.find((d) => d.id === req.headers['X-WaiveNexa-Delivery'])!;
    expect(delivery).toMatchObject({ status: 'SUCCEEDED', attempts: 1, responseStatus: 200, responseBody: 'ok', eventId: payload.id });
    expect(typeof delivery.durationMs).toBe('number');
    expect(f.db.tables.webhook.find((w) => w.id === webhookId)!.lastSuccessAt).toBeTruthy();
  });

  it('retries failures with backoff, then gives up after maxAttempts', async () => {
    sent.length = 0;
    respond = () => new Response('x'.repeat(5000), { status: 500 });
    await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name: 'Flaky' }).expect(201);
    await settle();
    expect(sent).toHaveLength(1);
    let d = f.db.tables.webhookDelivery.find((x) => x.id === sent[0]!.headers['X-WaiveNexa-Delivery'])!;
    expect(d).toMatchObject({ status: 'RETRYING', attempts: 1, responseStatus: 500, error: 'Endpoint responded with HTTP 500' });
    expect(d.responseBody.length).toBeLessThanOrEqual(2049);
    const wait = d.nextAttemptAt.getTime() - Date.now();
    expect(wait).toBeGreaterThan(8_000); // LINEAR, base 10s → 10s after attempt 1
    expect(wait).toBeLessThanOrEqual(10_000);

    const worker = f.app.get(WebhookWorker);
    expect(await worker.runOnce()).toBe(0); // not due yet
    expect(await worker.runOnce(new Date(Date.now() + 11_000))).toBe(1);
    d = f.db.tables.webhookDelivery.find((x) => x.id === d.id)!;
    expect(d).toMatchObject({ status: 'RETRYING', attempts: 2 });
    expect(d.nextAttemptAt.getTime() - Date.now()).toBeGreaterThan(18_000); // 2 × 10s

    expect(await worker.runOnce(new Date(Date.now() + 60_000))).toBe(1);
    d = f.db.tables.webhookDelivery.find((x) => x.id === d.id)!;
    expect(d).toMatchObject({ status: 'FAILED', attempts: 3, nextAttemptAt: null });
    expect(sent).toHaveLength(3);
    expect(new Set(sent.map((s) => JSON.parse(s.body).id)).size).toBe(1); // same event id on every attempt
  });

  it('computes fixed / linear / exponential backoff (capped)', () => {
    expect(backoffSeconds({ backoff: 'FIXED', backoffBaseSeconds: 30 }, 4)).toBe(30);
    expect(backoffSeconds({ backoff: 'LINEAR', backoffBaseSeconds: 30 }, 4)).toBe(120);
    expect(backoffSeconds({ backoff: 'EXPONENTIAL', backoffBaseSeconds: 30 }, 4)).toBe(240);
    expect(backoffSeconds({ backoff: 'EXPONENTIAL', backoffBaseSeconds: 3600 }, 20)).toBe(86_400);
  });

  it('disables an endpoint after consecutive failures and announces it', async () => {
    // 3 failed attempts so far (limit set to 3 for this suite) → already disabled.
    const w = f.db.tables.webhook.find((x) => x.id === webhookId)!;
    expect(w.status).toBe('DISABLED');
    expect(w.consecutiveFailures).toBe(3);
    await settle();
    expect(f.db.tables.activityLog.some((a) => a.action === 'webhook.disabled' && a.targetId === webhookId)).toBe(true);

    // Disabled endpoints receive nothing.
    sent.length = 0;
    await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name: 'Quiet' }).expect(201);
    await settle();
    expect(sent).toHaveLength(0);

    // Re-activating resets the failure counter.
    const res = await f.http.patch(`${f.base}/webhooks/${webhookId}`).set(f.as(f.owner.token)).send({ status: 'ACTIVE' }).expect(200);
    expect(res.body).toMatchObject({ status: 'ACTIVE', consecutiveFailures: 0 });
  });

  it('sends a test event to one endpoint and returns the result', async () => {
    sent.length = 0;
    respond = () => new Response(JSON.stringify({ received: true }), { status: 202 });
    const res = await f.http.post(`${f.base}/webhooks/${webhookId}/test`).set(f.as(f.owner.token)).send({ data: { hello: 'world' } }).expect(200);
    expect(res.body).toMatchObject({
      event: 'webhook.test',
      status: 'SUCCEEDED',
      responseStatus: 202,
      responseBody: '{"received":true}',
      request: { method: 'POST', url: 'https://hooks.example.com/waivenexa' },
    });
    expect(res.body.request.headers['X-WaiveNexa-Signature']).toBe('t=<timestamp>,v1=<signature>');
    expect(res.body.payload.data).toMatchObject({ hello: 'world', webhookId });
    await settle();
    expect(sent).toHaveLength(1); // the dispatcher does not fan test events out
    expect(verifySignature(secret, sent[0]!.body, sent[0]!.headers['X-WaiveNexa-Signature']!)).toBe(true);
  });

  it('records timeouts and network errors on test sends without retrying', async () => {
    respond = () => Promise.reject(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));
    const res = await f.http.post(`${f.base}/webhooks/${webhookId}/test`).set(f.as(f.owner.token)).send({}).expect(200);
    expect(res.body).toMatchObject({ status: 'FAILED', responseStatus: null, error: 'Timed out after 5000 ms', nextAttemptAt: null });
  });

  it('lists the delivery log with filters and shows one delivery in full', async () => {
    const all = await f.http.get(`${f.base}/webhooks/${webhookId}/deliveries`).set(f.as(manager.token)).expect(200);
    expect(all.body.total).toBe(4);
    const failed = await f.http.get(`${f.base}/webhooks/deliveries?status=FAILED`).set(f.as(manager.token)).expect(200);
    expect(failed.body.items.every((d: { status: string }) => d.status === 'FAILED')).toBe(true);
    expect(failed.body.total).toBe(2);
    const tests = await f.http.get(`${f.base}/webhooks/deliveries?event=webhook.test`).set(f.as(manager.token)).expect(200);
    expect(tests.body.total).toBe(2);
    expect(tests.body.items[0]).toMatchObject({ webhookUrl: 'https://hooks.example.com/waivenexa' });

    const one = await f.http.get(`${f.base}/webhooks/deliveries/${failed.body.items[0].id}`).set(f.as(manager.token)).expect(200);
    expect(one.body.payload).toBeTruthy();
    expect(one.body.request.headers['X-WaiveNexa-Event']).toBe(one.body.event);
  });

  it('redelivers an event with the same event id as a new delivery', async () => {
    sent.length = 0;
    const failed = await f.http.get(`${f.base}/webhooks/deliveries?status=FAILED&event=department.created`).set(f.as(f.owner.token)).expect(200);
    const original = failed.body.items[0];
    const res = await f.http.post(`${f.base}/webhooks/deliveries/${original.id}/redeliver`).set(f.as(f.owner.token)).expect(200);
    expect(res.body).toMatchObject({ status: 'SUCCEEDED', eventId: original.eventId, event: 'department.created' });
    expect(res.body.id).not.toBe(original.id);
    expect(JSON.parse(sent[0]!.body).id).toBe(original.eventId);
    await f.http.post(`${f.base}/webhooks/deliveries/${original.id}/redeliver`).set(f.as(manager.token)).expect(403);
  });

  it('rotates the secret: new signatures use the new secret only', async () => {
    const res = await f.http.post(`${f.base}/webhooks/${webhookId}/rotate-secret`).set(f.as(f.owner.token)).expect(200);
    expect(res.body.secret).not.toBe(secret);
    expect(res.body.webhook.secretPrefix).toBe(res.body.secret.slice(0, 12));
    sent.length = 0;
    await f.http.post(`${f.base}/webhooks/${webhookId}/test`).set(f.as(f.owner.token)).send({}).expect(200);
    const sig = sent[0]!.headers['X-WaiveNexa-Signature']!;
    expect(verifySignature(res.body.secret, sent[0]!.body, sig)).toBe(true);
    expect(verifySignature(secret, sent[0]!.body, sig)).toBe(false);
    secret = res.body.secret;
  });

  it('lists with search and status filter, updates and deletes', async () => {
    await f.http
      .post(`${f.base}/webhooks`)
      .set(f.as(f.owner.token))
      .send({ url: 'https://billing.example.org/hook', events: ['billing.invoice_paid'], status: 'PAUSED' })
      .expect(201);
    const search = await f.http.get(`${f.base}/webhooks?search=billing`).set(f.as(f.owner.token)).expect(200);
    expect(search.body.items.map((w: { url: string }) => w.url)).toEqual(['https://billing.example.org/hook']);
    const paused = await f.http.get(`${f.base}/webhooks?status=PAUSED`).set(f.as(f.owner.token)).expect(200);
    expect(paused.body.total).toBe(1);

    const upd = await f.http
      .patch(`${f.base}/webhooks/${webhookId}`)
      .set(f.as(f.owner.token))
      .send({ events: ['*'], headers: {}, timeoutMs: 2000 })
      .expect(200);
    expect(upd.body).toMatchObject({ events: ['*'], headers: {}, timeoutMs: 2000 });

    await f.http.delete(`${f.base}/webhooks/${webhookId}`).set(f.as(f.owner.token)).expect(200);
    await f.http.get(`${f.base}/webhooks/${webhookId}`).set(f.as(f.owner.token)).expect(404);
    expect(f.db.tables.webhookDelivery.filter((d) => d.webhookId === webhookId)).toHaveLength(0);
  });

  it('blocks private targets through the API when private URLs are not allowed', async () => {
    const service = f.app.get(WebhookDeliveryService);
    const spy = jest.spyOn(service, 'urlPolicy').mockReturnValue({ allowPrivate: false, requireHttps: true });
    try {
      for (const url of ['https://169.254.169.254/latest', 'https://localhost/hook', 'https://10.0.0.8/hook']) {
        await f.http
          .post(`${f.base}/webhooks`)
          .set(f.as(f.owner.token))
          .send({ url, events: ['*'] })
          .expect(400)
          .expect(({ body }) => expect(body.code).toBe('WEBHOOK_URL_FORBIDDEN'));
      }
      await f.http
        .post(`${f.base}/webhooks`)
        .set(f.as(f.owner.token))
        .send({ url: 'http://93.184.216.34/hook', events: ['*'] })
        .expect(400)
        .expect(({ body }) => expect(body.code).toBe('WEBHOOK_URL_INSECURE'));
    } finally {
      spy.mockRestore();
    }
  });

  it('writes audit records without secrets and activity entries', async () => {
    await settle();
    const audits = f.db.tables.auditLog.filter((a) => a.entityId === webhookId);
    expect(audits[0]).toMatchObject({ action: 'CREATE', module: 'webhooks', entityType: 'Webhook' });
    expect(audits.at(-1)!.action).toBe('DELETE');
    expect(audits.some((a) => a.changedFields.includes('signingKeyPrefix'))).toBe(true);
    expect(JSON.stringify(audits)).not.toContain(secret);
    const actions = f.db.tables.activityLog.filter((a) => a.targetId === webhookId).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['webhook.created', 'webhook.updated', 'webhook.secret_rotated', 'webhook.test', 'webhook.deleted']));
  });
});

describe('Webhook SSRF guard', () => {
  const strict = { allowPrivate: false, requireHttps: true };

  it('flags private, loopback, link-local and metadata addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', 'garbage']) {
      expect([ip, isBlockedAddress(ip)]).toEqual([ip, true]);
    }
    for (const ip of ['8.8.8.8', '93.184.216.34', '2606:4700:4700::1111']) expect([ip, isBlockedAddress(ip)]).toEqual([ip, false]);
  });

  it('rejects internal targets by IP literal, hostname or DNS answer', async () => {
    const resolve = async (host: string) => (host === 'evil.example.com' ? ['10.0.0.5'] : host === 'mixed.example.com' ? ['8.8.8.8', '127.0.0.1'] : ['93.184.216.34']);
    const policy = { ...strict, resolve };
    for (const url of ['https://127.0.0.1/x', 'https://[::1]/x', 'https://169.254.169.254/latest/meta-data', 'https://localhost/x', 'https://evil.example.com/x', 'https://mixed.example.com/x', 'https://metadata.google.internal/']) {
      await expect(assertSafeWebhookUrl(url, policy)).rejects.toMatchObject({ code: 'WEBHOOK_URL_FORBIDDEN' });
    }
    await expect(assertSafeWebhookUrl('http://example.com/x', policy)).rejects.toMatchObject({ code: 'WEBHOOK_URL_INSECURE' });
    await expect(assertSafeWebhookUrl('https://unknown.example.com/x', { ...strict, resolve: async () => { throw new Error('ENOTFOUND'); } })).rejects.toMatchObject({ code: 'WEBHOOK_URL_UNRESOLVABLE' });
    await expect(assertSafeWebhookUrl('https://good.example.com/x', policy)).resolves.toBeInstanceOf(URL);
    await expect(assertSafeWebhookUrl('http://localhost:3000/x', { allowPrivate: true, requireHttps: false })).resolves.toBeInstanceOf(URL);
  });

});
