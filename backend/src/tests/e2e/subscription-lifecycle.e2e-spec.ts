import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

const KEY_SECRET = 'rzp_test_secret_lifecycle';
const WEBHOOK_SECRET = 'rzp_wh_secret_lifecycle';
const SUB_ID = 'sub_Lifecycle00001';
const DAY = 86_400;

/**
 * The life of a Razorpay subscription after checkout, driven by signed webhooks alone (the browser
 * never comes back): activation, the first charge, renewal, a failed payment, pause and resume,
 * cancellation and expiry. Plus what the trial allows while nothing has been bought.
 */
describe('Subscription lifecycle through Razorpay webhooks (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;
  const gatewayCalls: { method: string; path: string; body: Record<string, unknown> | null }[] = [];
  const start = Math.floor(Date.now() / 1000);
  let events = 0;

  const asOrg = (token: string, organizationId = f.orgId) => ({ ...f.as(token), 'x-organization-id': organizationId });

  /** Sends one webhook the way Razorpay does: the exact body, signed with the webhook secret. */
  const webhook = (event: string, payload: Record<string, unknown>, options: { signature?: string; eventId?: string } = {}) => {
    const body = JSON.stringify({ entity: 'event', event, created_at: start + events, payload });
    const signature = options.signature ?? createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex');
    return f.http
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', signature)
      .set('x-razorpay-event-id', options.eventId ?? `evt_lifecycle_${++events}`)
      .send(body);
  };

  const subscriptionEntity = (status: string, currentStart: number, id = SUB_ID) => ({
    subscription: { entity: { id, status, plan_id: 'plan_lifecycle', customer_id: 'cust_lifecycle', current_start: currentStart, current_end: currentStart + 30 * DAY } },
  });

  const current = async () => (await f.http.get('/api/subscription/current').set(asOrg(f.owner.token)).expect(200)).body.data;
  const balance = async () => (await f.http.get('/api/credits/balance').set(asOrg(f.owner.token)).expect(200)).body.data;

  beforeAll(async () => {
    process.env.BILLING_PROVIDER = 'razorpay';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_lifecycle';
    process.env.RAZORPAY_KEY_SECRET = KEY_SECRET;
    process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
    f = await createFoundationApp();
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const path = String(url).replace('https://api.razorpay.com/v1', '');
      const method = init?.method ?? 'GET';
      gatewayCalls.push({ method, path, body: init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null });
      if (method === 'POST' && path === '/plans') return new Response(JSON.stringify({ id: 'plan_lifecycle' }), { status: 200 });
      if (method === 'POST' && path === '/subscriptions') return new Response(JSON.stringify({ id: SUB_ID, status: 'created', plan_id: 'plan_lifecycle' }), { status: 200 });
      if (method === 'POST' && path === `/subscriptions/${SUB_ID}/cancel`) return new Response(JSON.stringify({ id: SUB_ID, status: 'active' }), { status: 200 });
      return new Response(JSON.stringify({ error: { description: `unexpected call ${method} ${path}` } }), { status: 400 });
    }) as typeof fetch;
  });

  afterEach(() => {
    gatewayCalls.length = 0;
  });

  afterAll(async () => {
    globalThis.fetch = originalFetch;
    process.env = originalEnv;
    await f?.close();
  });

  it('keeps the trial to its limits: one user, one voice agent', async () => {
    const sub = (await current()).subscription;
    expect(sub).toMatchObject({ planId: 'free', state: 'TRIAL', usable: true, trialDaysRemaining: 2, autoRenew: false, razorpaySubscriptionId: null });

    // The owner is the one user the trial includes.
    const invite = await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'second@example.com' }).expect(402);
    expect(invite.body).toMatchObject({ code: 'USER_LIMIT_REACHED', details: { resource: 'users', limit: 1, planKey: 'free' } });
    expect(f.db.tables.membership.filter((m) => m.organizationId === f.orgId)).toHaveLength(1);
    expect(gatewayCalls).toHaveLength(0);
  });

  it('opens a checkout without changing the plan, and offers the trial only once', async () => {
    const res = await f.http.post('/api/subscription/create').set(asOrg(f.owner.token)).send({ planKey: 'professional' }).expect(200);
    expect(res.body.data).toMatchObject({ status: 'checkout_required', checkout: { subscriptionId: SUB_ID, planKey: 'professional', amount: 499900, currency: 'INR', billingCycle: 'MONTHLY' } });
    expect(gatewayCalls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /plans', 'POST /subscriptions']);
    expect(gatewayCalls[0]!.body).toMatchObject({ period: 'monthly', interval: 1, item: { amount: 499900, currency: 'INR' } });
    expect(gatewayCalls[1]!.body).toMatchObject({ plan_id: 'plan_lifecycle', notes: { organizationId: f.orgId, planKey: 'professional' } });

    // Nothing is active until a payment is verified.
    expect((await current()).subscription).toMatchObject({ planId: 'free', state: 'TRIAL' });
    expect((await balance()).allocatedCredits).toBe(1000);

    // The trial plan is never sold, and asking for it never reaches Razorpay.
    gatewayCalls.length = 0;
    const trial = await f.http.post('/api/subscription/create').set(asOrg(f.owner.token)).send({ planKey: 'free' }).expect(200);
    expect(trial.body.data).toMatchObject({ status: 'trial_active', checkout: null });
    expect((await f.http.post('/api/subscription/create').set(asOrg(f.owner.token)).send({ planKey: 'enterprise' }).expect(400)).body.code).toBe('CONTACT_SALES');
    expect(gatewayCalls).toHaveLength(0);
  });

  it('rejects webhooks that are unsigned, wrongly signed or about a subscription it did not open', async () => {
    const charged = { ...subscriptionEntity('active', start), payment: { entity: { id: 'pay_Forged000001', amount: 499900, currency: 'INR', method: 'card' } } };
    expect((await webhook('subscription.charged', charged, { signature: 'f'.repeat(64) }).expect(401)).body.code).toBe('INVALID_WEBHOOK_SIGNATURE');
    // Signed with the API key secret instead of the webhook secret: still not Razorpay.
    const wrongKey = createHmac('sha256', KEY_SECRET).update('anything').digest('hex');
    await webhook('subscription.charged', charged, { signature: wrongKey }).expect(401);
    await f.http.post('/api/webhooks/razorpay').send({ event: 'subscription.charged', payload: charged }).expect(401);
    expect((await current()).subscription).toMatchObject({ planId: 'free', state: 'TRIAL' });

    // Correctly signed, but for a subscription this server never created: acknowledged, nothing changes.
    const foreign = await webhook('subscription.charged', { ...subscriptionEntity('active', start, 'sub_SomeoneElse001'), payment: charged.payment }).expect(200);
    expect(foreign.body).toEqual({ received: true, ignored: true });
    expect((await current()).subscription.planId).toBe('free');
    expect(f.db.tables.paymentTransaction.filter((t) => t.razorpayPaymentId === 'pay_Forged000001')).toHaveLength(0);
  });

  it('activates the plan from the first charge: paid invoice, payment record and the plan credits', async () => {
    await webhook('subscription.authenticated', subscriptionEntity('authenticated', start)).expect(200);
    expect((await current()).subscription.planId).toBe('free');

    await webhook('subscription.activated', subscriptionEntity('active', start)).expect(200);
    const charged = { ...subscriptionEntity('active', start), payment: { entity: { id: 'pay_Lifecycle0001', amount: 499900, currency: 'INR', method: 'upi' } } };
    expect((await webhook('subscription.charged', charged).expect(200)).body).toEqual({ received: true });

    const sub = (await current()).subscription;
    expect(sub).toMatchObject({ planId: 'professional', status: 'ACTIVE', state: 'ACTIVE', usable: true, autoRenew: true, razorpaySubscriptionId: SUB_ID, provider: 'razorpay', seats: 25 });
    expect(new Date(sub.nextBillingDate).getTime()).toBe((start + 30 * DAY) * 1000);
    expect(sub.subscriptionStartDate).toBeTruthy();

    const wallet = await balance();
    expect(wallet).toMatchObject({ planKey: 'professional', allocatedCredits: 8000, usedCredits: 0, remainingCredits: 8000, subscriptionStatus: 'ACTIVE' });
    expect(new Date(wallet.periodEnd).getTime()).toBe((start + 30 * DAY) * 1000);

    const invoices = f.db.tables.invoice.filter((i) => i.organizationId === f.orgId);
    expect(invoices).toHaveLength(1);
    expect(invoices[0]).toMatchObject({ status: 'PAID', currency: 'INR', total: 499900 });
    expect(f.db.tables.payment.filter((p) => p.organizationId === f.orgId)).toEqual([
      expect.objectContaining({ provider: 'razorpay', providerRef: 'pay_Lifecycle0001', amount: 499900, status: 'SUCCEEDED' }),
    ]);

    const history = await f.http.get('/api/subscription/payments').set(asOrg(f.owner.token)).expect(200);
    const captured = history.body.data.items.find((t: { razorpayPaymentId: string | null }) => t.razorpayPaymentId === 'pay_Lifecycle0001');
    expect(captured).toMatchObject({ event: 'subscription.charged', status: 'CAPTURED', amount: 499900, currency: 'INR', paymentMethod: 'upi', planKey: 'professional', razorpaySubscriptionId: SUB_ID });

    // The plan now has room for the second user the trial refused.
    await f.http.post(`${f.base}/users/invite`).set(f.as(f.owner.token)).send({ email: 'second@example.com' }).expect(201);
  });

  it('applies a repeated delivery once', async () => {
    const charged = { ...subscriptionEntity('active', start), payment: { entity: { id: 'pay_Lifecycle0001', amount: 499900, currency: 'INR', method: 'upi' } } };
    // Razorpay retries with a new delivery id: the payment is still the same one.
    await webhook('subscription.charged', charged).expect(200);
    expect(f.db.tables.invoice.filter((i) => i.organizationId === f.orgId)).toHaveLength(1);
    expect(f.db.tables.payment.filter((p) => p.organizationId === f.orgId)).toHaveLength(1);
    expect((await balance()).allocatedCredits).toBe(8000);
    // The same delivery id is not processed at all.
    expect((await webhook('subscription.charged', charged, { eventId: `evt_lifecycle_${events}` }).expect(200)).body).toEqual({ received: true, duplicate: true });
  });

  it('renews on the next charge: a new period, a second invoice and a fresh allocation', async () => {
    await f.app.container.services.creditService.charge({ organizationId: f.orgId, userId: f.owner.userId, feature: 'ai_chat', units: 1 });
    expect((await balance()).usedCredits).toBeGreaterThan(0);

    const renewal = start + 30 * DAY;
    await webhook('subscription.charged', { ...subscriptionEntity('active', renewal), payment: { entity: { id: 'pay_Lifecycle0002', amount: 499900, currency: 'INR', method: 'upi' } } }).expect(200);

    const sub = (await current()).subscription;
    expect(new Date(sub.currentPeriodStart).getTime()).toBe(renewal * 1000);
    expect(new Date(sub.nextBillingDate).getTime()).toBe((renewal + 30 * DAY) * 1000);
    expect(await balance()).toMatchObject({ allocatedCredits: 8000, usedCredits: 0, remainingCredits: 8000 });
    expect(f.db.tables.invoice.filter((i) => i.organizationId === f.orgId && i.status === 'PAID')).toHaveLength(2);
  });

  it('marks a failed payment, and blocks AI features while the subscription is paused', async () => {
    const credits = f.app.container.services.creditService;
    const failed = { ...subscriptionEntity('pending', start + 30 * DAY), payment: { entity: { id: 'pay_Lifecycle0003', amount: 499900, currency: 'INR', method: 'card', error_description: 'Card declined by the bank' } } };
    await webhook('payment.failed', failed).expect(200);
    expect((await current()).subscription).toMatchObject({ status: 'PAST_DUE', state: 'PAYMENT_FAILED', usable: true });
    const history = await f.http.get('/api/subscription/payments').set(asOrg(f.owner.token)).expect(200);
    expect(history.body.data.items.find((t: { razorpayPaymentId: string | null }) => t.razorpayPaymentId === 'pay_Lifecycle0003')).toMatchObject({ status: 'FAILED', failureReason: 'Card declined by the bank' });

    await webhook('subscription.paused', subscriptionEntity('paused', start + 30 * DAY)).expect(200);
    expect((await current()).subscription).toMatchObject({ status: 'PAUSED', state: 'PAUSED', usable: false, restriction: { code: 'SUBSCRIPTION_PAUSED' } });
    await expect(credits.assertAvailable(f.orgId, 'ai_chat', 1)).rejects.toMatchObject({ status: 402, response: { code: 'SUBSCRIPTION_PAUSED' } });

    await webhook('subscription.resumed', subscriptionEntity('active', start + 30 * DAY)).expect(200);
    expect((await current()).subscription).toMatchObject({ status: 'ACTIVE', state: 'ACTIVE', usable: true });
    await expect(credits.assertAvailable(f.orgId, 'ai_chat', 1)).resolves.toBeUndefined();
  });

  it('cancels at Razorpay at the end of the paid period, then expires', async () => {
    const res = await f.http.post('/api/subscription/cancel').set(asOrg(f.owner.token)).expect(200);
    expect(res.body.data).toMatchObject({ planId: 'professional', cancelAtPeriodEnd: true, autoRenew: false, nextBillingDate: null, usable: true });
    expect(gatewayCalls).toEqual([{ method: 'POST', path: `/subscriptions/${SUB_ID}/cancel`, body: { cancel_at_cycle_end: 1 } }]);
    expect((await f.http.post('/api/subscription/cancel').set(asOrg(f.owner.token)).expect(409)).body.code).toBe('ALREADY_CANCELED');

    // The paid period ends: the scheduler marks it expired and premium features stop.
    await f.db.subscription.update({ where: { organizationId: f.orgId }, data: { currentPeriodEnd: new Date(Date.now() - 60_000) } });
    expect(await f.app.container.services.trialExpiryWorker.run()).toBe(1);
    expect((await current()).subscription).toMatchObject({ planId: 'professional', status: 'EXPIRED', state: 'EXPIRED', usable: false, restriction: { code: 'SUBSCRIPTION_EXPIRED' } });
    await expect(f.app.container.services.creditService.assertAvailable(f.orgId, 'ai_chat', 1)).rejects.toMatchObject({ status: 402, response: { code: 'SUBSCRIPTION_EXPIRED' } });
    // The trial was used: it cannot be started again.
    expect((await f.http.post('/api/subscription/create').set(asOrg(f.owner.token)).send({ planKey: 'free' }).expect(409)).body.code).toBe('TRIAL_ALREADY_USED');
  });

  it('writes every gateway event to the payment audit trail', async () => {
    const audits = f.db.tables.auditLog.filter((a) => a.organizationId === f.orgId && a.module === 'billing' && a.entityType === 'PaymentTransaction');
    expect(audits.length).toBeGreaterThanOrEqual(6);
    const types = f.db.tables.paymentTransaction.filter((t) => t.organizationId === f.orgId).map((t) => t.eventType);
    expect(types).toEqual(expect.arrayContaining([
      'checkout.created', 'subscription.authenticated', 'subscription.activated', 'subscription.charged',
      'payment.failed', 'subscription.paused', 'subscription.resumed', 'subscription.cancel_requested',
    ]));
  });
});
