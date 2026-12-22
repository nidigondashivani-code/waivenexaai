import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

type FetchArgs = [input: string | URL | Request, init?: RequestInit];
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const urlOf = (input: FetchArgs[0]) => (typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);

/**
 * Integrations end to end: catalog + status, credential connections verified live (fetch stubbed),
 * secrets encrypted and masked, OAuth authorization-code flow with single-use state, test /
 * reconnect / disconnect, error notifications, RBAC, audit and activity.
 */
describe('Integrations (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let member: Awaited<ReturnType<FoundationApp['member']>>;
  let fetchMock: jest.Mock<(...args: FetchArgs) => Promise<Response>>;
  // Format-valid dummy key, assembled at runtime so no key-shaped literal sits in the source (secret scanners).
  const STRIPE_KEY = ['sk', 'test', 'dummyplaceholder0000'].join('_');

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    member = await f.member('member@example.com', 'MEMBER');
    fetchMock = jest.fn<(...args: FetchArgs) => Promise<Response>>();
    jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock as unknown as typeof fetch);
  });

  afterEach(() => {
    fetchMock.mockReset();
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    delete process.env.INTEGRATION_SLACK_CLIENT_ID;
    delete process.env.INTEGRATION_SLACK_CLIENT_SECRET;
    await f?.close();
  });

  it('lists the provider catalog with connection status, search and category filters', async () => {
    const res = await f.http.get(`${f.base}/integrations`).set(f.as(admin.token)).expect(200);
    const keys = res.body.map((p: { key: string }) => p.key);
    expect(keys).toEqual([
      'google', 'microsoft', 'slack', 'microsoft-teams', 'zoom', 'meta', 'whatsapp', 'twilio', 'stripe', 'razorpay',
      'salesforce', 'hubspot', 'zoho', 'rest-api', 'webhook', 'custom-oauth',
    ]);
    const stripe = res.body.find((p: { key: string }) => p.key === 'stripe');
    expect(stripe).toMatchObject({ authType: 'api_key', category: 'Payments', supportsTest: true, connection: null });
    expect(stripe.fields[0]).toEqual(expect.objectContaining({ key: 'secretKey', secret: true, required: true }));
    expect(stripe.fields[0].pattern).toBeUndefined();
    expect(res.body.find((p: { key: string }) => p.key === 'slack').oauthConfigured).toBe(false);

    const payments = await f.http.get(`${f.base}/integrations?category=payments`).set(f.as(admin.token)).expect(200);
    expect(payments.body.map((p: { key: string }) => p.key)).toEqual(['stripe', 'razorpay']);
    const search = await f.http.get(`${f.base}/integrations?search=teams`).set(f.as(admin.token)).expect(200);
    expect(search.body.map((p: { key: string }) => p.key)).toEqual(['microsoft-teams']);
    await f.http.get(`${f.base}/integrations/nope`).set(f.as(admin.token)).expect(404)
      .expect(({ body }) => expect(body.code).toBe('INTEGRATION_NOT_FOUND'));
  });

  it('validates credential fields', async () => {
    const res = await f.http
      .post(`${f.base}/integrations/stripe/connect`)
      .set(f.as(admin.token))
      .send({ fields: { secretKey: 'pk_live_nope', extra: 'x' } })
      .expect(400);
    expect(res.body.code).toBe('INTEGRATION_INVALID_FIELDS');
    expect(Object.keys(res.body.details.fields).sort()).toEqual(['extra', 'secretKey']);
    await f.http.post(`${f.base}/integrations/slack/connect`).set(f.as(admin.token)).send({ fields: {} }).expect(400)
      .expect(({ body }) => expect(body.code).toBe('INTEGRATION_OAUTH_REQUIRED'));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects credentials the provider refuses and saves nothing', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { message: 'Invalid API Key provided' } }, 401));
    const res = await f.http
      .post(`${f.base}/integrations/stripe/connect`)
      .set(f.as(admin.token))
      .send({ fields: { secretKey: STRIPE_KEY } })
      .expect(400);
    expect(res.body).toMatchObject({ code: 'INTEGRATION_VERIFICATION_FAILED' });
    expect(res.body.message).toContain('Invalid API Key provided');
    expect(f.db.tables.integration).toHaveLength(0);
  });

  it('connects Stripe after a live check, encrypting the key and returning only a masked hint', async () => {
    fetchMock.mockResolvedValueOnce(json({ object: 'balance', livemode: false }));
    const res = await f.http
      .post(`${f.base}/integrations/stripe/connect`)
      .set(f.as(admin.token))
      .send({ fields: { secretKey: STRIPE_KEY } })
      .expect(200);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(urlOf(url)).toBe('https://api.stripe.com/v1/balance');
    expect((init!.headers as Record<string, string>).Authorization).toBe(`Bearer ${STRIPE_KEY}`);
    expect(res.body.connection).toMatchObject({
      status: 'CONNECTED',
      accountLabel: 'Test mode',
      credentialHints: { secretKey: 'sk_t••••0000' },
      connectedBy: { id: admin.userId },
      lastError: null,
    });
    expect(JSON.stringify(res.body)).not.toContain(STRIPE_KEY);
    const row = f.db.tables.integration[0]!;
    expect(row.credentialsEnc).toMatch(/^v1\./);
    expect(row.credentialsEnc).not.toContain(STRIPE_KEY);

    const list = await f.http.get(`${f.base}/integrations`).set(f.as(admin.token)).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(STRIPE_KEY);
    expect(list.body.find((p: { key: string }) => p.key === 'stripe').connection.status).toBe('CONNECTED');
  });

  it('keeps the stored secret when updating with a blank secret field', async () => {
    fetchMock.mockResolvedValueOnce(json({ livemode: false }));
    await f.http
      .post(`${f.base}/integrations/stripe/connect`)
      .set(f.as(admin.token))
      .send({ fields: { secretKey: '' }, accountLabel: 'Acme payments' })
      .expect(200)
      .expect(({ body }) => expect(body.connection).toMatchObject({ accountLabel: 'Acme payments', credentialHints: { secretKey: 'sk_t••••0000' } }));
    expect((fetchMock.mock.calls[0]![1]!.headers as Record<string, string>).Authorization).toBe(`Bearer ${STRIPE_KEY}`);
  });

  it('connects Twilio with basic auth', async () => {
    const sid = 'AC' + 'a'.repeat(32);
    fetchMock.mockResolvedValueOnce(json({ sid, friendly_name: 'Acme Twilio' }));
    const res = await f.http
      .post(`${f.base}/integrations/twilio/connect`)
      .set(f.as(admin.token))
      .send({ fields: { accountSid: sid, authToken: 'b'.repeat(32) } })
      .expect(200);
    expect(urlOf(fetchMock.mock.calls[0]![0])).toBe(`https://api.twilio.com/2010-04-01/Accounts/${sid}.json`);
    expect(res.body.connection).toMatchObject({ status: 'CONNECTED', accountLabel: 'Acme Twilio', config: { accountSid: sid } });
    expect(res.body.connection.credentialHints).toEqual({ authToken: 'bbbb••••bbbb' });
  });

  it('marks a connection as errored when a test fails, and notifies integration managers once', async () => {
    fetchMock.mockResolvedValueOnce(json({ error: { message: 'Expired API Key provided' } }, 401));
    const res = await f.http.post(`${f.base}/integrations/stripe/test`).set(f.as(admin.token)).expect(200);
    expect(res.body.connection.status).toBe('ERROR');
    expect(res.body.connection.lastError).toContain('Expired API Key provided');
    await f.flush();
    const notes = f.db.tables.notification.filter((n) => n.type === 'integration.error');
    expect(notes.map((n) => n.userId).sort()).toEqual([f.owner.userId, admin.userId].sort());
    expect(notes[0]).toMatchObject({ severity: 'CRITICAL', category: 'integrations', link: '/dashboard/integrations' });

    // A second failure does not notify again; reconnect with working credentials recovers.
    fetchMock.mockResolvedValueOnce(json({ error: { message: 'Expired API Key provided' } }, 401));
    await f.http.post(`${f.base}/integrations/stripe/test`).set(f.as(admin.token)).expect(200);
    fetchMock.mockResolvedValueOnce(json({ livemode: false }));
    const re = await f.http.post(`${f.base}/integrations/stripe/reconnect`).set(f.as(admin.token)).expect(200);
    expect(re.body).toMatchObject({ authorizeUrl: null, provider: { connection: { status: 'CONNECTED', lastError: null } } });
    await f.flush();
    expect(f.db.tables.notification.filter((n) => n.type === 'integration.error')).toHaveLength(2);
  });

  it('reports INTEGRATION_NOT_CONFIGURED for OAuth providers without server credentials', async () => {
    await f.http.post(`${f.base}/integrations/slack/oauth/start`).set(f.as(admin.token)).send({}).expect(400)
      .expect(({ body }) => {
        expect(body.code).toBe('INTEGRATION_NOT_CONFIGURED');
        expect(body.message).toContain('INTEGRATION_SLACK_CLIENT_ID');
      });
    await f.http.post(`${f.base}/integrations/stripe/oauth/start`).set(f.as(admin.token)).send({}).expect(400)
      .expect(({ body }) => expect(body.code).toBe('INTEGRATION_OAUTH_NOT_SUPPORTED'));
  });

  it('runs the OAuth authorization-code flow with a single-use state', async () => {
    process.env.INTEGRATION_SLACK_CLIENT_ID = 'slack-client';
    process.env.INTEGRATION_SLACK_CLIENT_SECRET = 'slack-secret';
    const catalog = await f.http.get(`${f.base}/integrations/slack`).set(f.as(admin.token)).expect(200);
    expect(catalog.body.oauthConfigured).toBe(true);

    const start = await f.http.post(`${f.base}/integrations/slack/oauth/start`).set(f.as(admin.token)).send({}).expect(200);
    const authorize = new URL(start.body.authorizeUrl);
    expect(authorize.origin + authorize.pathname).toBe('https://slack.com/oauth/v2/authorize');
    expect(authorize.searchParams.get('client_id')).toBe('slack-client');
    expect(authorize.searchParams.get('scope')).toBe('chat:write,channels:read,users:read');
    expect(authorize.searchParams.get('redirect_uri')).toMatch(/\/integrations\/oauth\/slack\/callback$/);
    const state = authorize.searchParams.get('state')!;
    expect(state.length).toBeGreaterThanOrEqual(43);

    fetchMock
      .mockResolvedValueOnce(json({ ok: true, access_token: 'xoxb-secret-token', token_type: 'bot', scope: 'chat:write,channels:read', team: { id: 'T1', name: 'Acme' } }))
      .mockResolvedValueOnce(json({ ok: true, team: 'Acme HQ', url: 'https://acme.slack.com/' }));
    const cb = await f.http.get(`/api/v1/integrations/oauth/slack/callback?code=abc&state=${encodeURIComponent(state)}`).expect(302);
    expect(cb.headers.location).toBe('http://localhost:3000/dashboard/integrations?provider=slack&result=connected');
    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]!;
    expect(urlOf(tokenUrl)).toBe('https://slack.com/api/oauth.v2.access');
    const form = new URLSearchParams(String(tokenInit!.body));
    expect(Object.fromEntries(form)).toMatchObject({ grant_type: 'authorization_code', code: 'abc', client_id: 'slack-client', client_secret: 'slack-secret' });

    const view = await f.http.get(`${f.base}/integrations/slack`).set(f.as(admin.token)).expect(200);
    expect(view.body.connection).toMatchObject({
      status: 'CONNECTED',
      accountLabel: 'Acme HQ',
      scopes: ['chat:write', 'channels:read'],
      config: { teamName: 'Acme', teamId: 'T1' },
      credentialHints: {},
      connectedBy: { id: admin.userId },
    });
    expect(JSON.stringify(view.body)).not.toContain('xoxb-secret-token');

    // The state cannot be replayed.
    const replay = await f.http.get(`/api/v1/integrations/oauth/slack/callback?code=abc&state=${encodeURIComponent(state)}`).expect(302);
    expect(replay.headers.location).toContain('result=error');
    // Provider-side denial is reported back to the dashboard.
    const again = await f.http.post(`${f.base}/integrations/slack/reconnect`).set(f.as(admin.token)).expect(200);
    const state2 = new URL(again.body.authorizeUrl).searchParams.get('state')!;
    const denied = await f.http.get(`/api/v1/integrations/oauth/slack/callback?error=access_denied&state=${encodeURIComponent(state2)}`).expect(302);
    expect(new URL(denied.headers.location!).searchParams.get('result')).toBe('error');
  });

  it('enforces permissions: employees read only when granted integration:read, only integration managers change', async () => {
    await f.http.get(`${f.base}/integrations`).set(f.as(member.token)).expect(403);
    await f.http.get(`${f.base}/integrations/stripe`).set(f.as(member.token)).expect(403);
    await f.http.post(`${f.base}/integrations/stripe/connect`).set(f.as(member.token)).send({ fields: { secretKey: STRIPE_KEY } }).expect(403);
    await f.http.post(`${f.base}/integrations/stripe/test`).set(f.as(member.token)).expect(403);
    await f.http.delete(`${f.base}/integrations/stripe`).set(f.as(member.token)).expect(403);
    // Employees do not read integrations by default. Granting integration:read lets one read (never change);
    // taking it away again closes the catalog.
    const viewer = await f.member('viewer@example.com', 'MEMBER');
    await f.http.put(`${f.base}/permissions/users/${viewer.userId}/overrides`).set(f.as(f.owner.token)).send({ permission: 'integration:read', effect: 'ALLOW' }).expect(200);
    const list = await f.http.get(`${f.base}/integrations`).set(f.as(viewer.token)).expect(200);
    expect(JSON.stringify(list.body)).not.toContain(STRIPE_KEY);
    await f.http.post(`${f.base}/integrations/stripe/test`).set(f.as(viewer.token)).expect(403);
    await f.http.put(`${f.base}/permissions/users/${viewer.userId}/overrides`).set(f.as(f.owner.token)).send({ permission: 'integration:read', effect: 'DENY' }).expect(200);
    await f.http.get(`${f.base}/integrations`).set(f.as(viewer.token)).expect(403);
  });

  it('disconnects, wiping the credentials', async () => {
    const res = await f.http.delete(`${f.base}/integrations/stripe`).set(f.as(admin.token)).expect(200);
    expect(res.body.connection).toMatchObject({ status: 'DISCONNECTED', credentialHints: {} });
    const row = f.db.tables.integration.find((r) => r.provider === 'stripe')!;
    expect(row.credentialsEnc).toBeNull();
    await f.http.delete(`${f.base}/integrations/stripe`).set(f.as(admin.token)).expect(404);
    await f.http.post(`${f.base}/integrations/stripe/test`).set(f.as(admin.token)).expect(409)
      .expect(({ body }) => expect(body.code).toBe('INTEGRATION_NOT_CONNECTED'));
  });

  it('writes audit records (secrets redacted) and activity entries', async () => {
    await f.flush();
    const stripeId = f.db.tables.integration.find((r) => r.provider === 'stripe')!.id;
    const audits = f.db.tables.auditLog.filter((a) => a.entityId === stripeId);
    expect(audits[0]).toMatchObject({ action: 'CREATE', module: 'integrations', actorUserId: admin.userId });
    expect(JSON.stringify(audits)).not.toContain(STRIPE_KEY);
    const activity = f.db.tables.activityLog.filter((a) => a.targetId === stripeId).map((a) => a.description);
    expect(activity).toEqual(expect.arrayContaining(['connected Stripe', 'disconnected Stripe']));
    const slackId = f.db.tables.integration.find((r) => r.provider === 'slack')!.id;
    expect(f.db.tables.activityLog.find((a) => a.targetId === slackId && a.action === 'integration.connected')).toMatchObject({
      actorUserId: admin.userId,
    });
  });
});
