import { createHmac } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { TRIAL_EXPIRED_MESSAGE, INSUFFICIENT_CREDITS_MESSAGE } from '#app/services/billing/subscription-state.js';

describe('Subscription, 2-Day Free Trial, Razorpay & Credits (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let employee: Awaited<ReturnType<FoundationApp['member']>>;
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeAll(async () => {
    process.env.BILLING_PROVIDER = 'razorpay';
    process.env.RAZORPAY_KEY_ID = 'rzp_test_key123';
    process.env.RAZORPAY_KEY_SECRET = 'rzp_test_secret_456';
    process.env.RAZORPAY_WEBHOOK_SECRET = 'rzp_wh_secret_789';
    process.env.STRIPE_SECRET_KEY = 'sk_test_gavox_123';
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_gavox_456';
    process.env.STRIPE_PUBLIC_KEY = 'pk_test_gavox_789';
    f = await createFoundationApp();
    employee = await f.member('employee@example.com', 'MEMBER');
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  afterAll(async () => {
    process.env = originalEnv;
    await f?.close();
  });

  const asOrg = (token: string, organizationId = f.orgId) => ({ ...f.as(token), 'x-organization-id': organizationId });

  it('lists database-driven plans publicly on GET /api/plans', async () => {
    const res = await f.http.get('/api/plans').expect(200);
    expect(res.body.success).toBe(true);
    const keys = res.body.data.plans.map((p: { key: string }) => p.key);
    expect(keys).toEqual(expect.arrayContaining(['free', 'starter', 'professional', 'business', 'enterprise']));
    const trial = res.body.data.plans.find((p: { key: string }) => p.key === 'free');
    expect(trial).toMatchObject({ isTrial: true, trialDays: 2, credits: 1000, monthlyCredits: 1000, voiceMinutes: 50, maxUsers: 1, maxAgents: 5, maxDocuments: 10, voiceCloningEnabled: false, whatsappEnabled: false, bulkCallingEnabled: false });
    const pro = res.body.data.plans.find((p: { key: string }) => p.key === 'professional');
    expect(pro).toMatchObject({ credits: 8000, voiceCloningEnabled: true, whatsappEnabled: false, bulkCallingEnabled: false });
    const biz = res.body.data.plans.find((p: { key: string }) => p.key === 'business');
    expect(biz).toMatchObject({ credits: 15000, voiceCloningEnabled: true, whatsappEnabled: true, bulkCallingEnabled: false });
    const ent = res.body.data.plans.find((p: { key: string }) => p.key === 'enterprise');
    expect(ent).toMatchObject({ credits: 20000, voiceCloningEnabled: true, whatsappEnabled: true, bulkCallingEnabled: true });
  });

  it('starts a 2-day free trial without calling Razorpay and allocates 1000 credits', async () => {
    const fetchSpy = jest.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const org = await f.app.container.services.organizationsService.create(f.owner.userId, { name: 'Trial Org' });
    await f.app.container.services.creditService.initializeOrganization(org.id, 'free');

    const sub = await f.db.subscription.findUnique({ where: { organizationId: org.id } });
    expect(sub).toMatchObject({ planKey: 'free', status: 'TRIALING' });
    expect(sub.trialEndsAt).toBeTruthy();
    const diffDays = Math.round((sub.trialEndsAt.getTime() - sub.currentPeriodStart.getTime()) / 86_400_000);
    expect(diffDays).toBe(2);
    expect(fetchSpy).not.toHaveBeenCalled();

    const bal = await f.http.get('/api/credits/balance').set({ ...f.as(f.owner.token), 'x-organization-id': org.id }).expect(200);
    expect(bal.body.data).toMatchObject({ planKey: 'free', allocatedCredits: 1000, usedCredits: 0, remainingCredits: 1000 });
  });

  it('expires due trials automatically and blocks AI operations with TRIAL_EXPIRED', async () => {
    const org = await f.app.container.services.organizationsService.create(f.owner.userId, { name: 'Expired Trial Org' });
    await f.app.container.services.creditService.initializeOrganization(org.id, 'free');
    await f.db.subscription.update({
      where: { organizationId: org.id },
      data: { trialEndsAt: new Date(Date.now() - 60_000), currentPeriodEnd: new Date(Date.now() - 60_000) },
    });

    const expiredCount = await f.app.container.services.trialExpiryWorker.run();
    expect(expiredCount).toBeGreaterThanOrEqual(1);

    const sub = await f.db.subscription.findUnique({ where: { organizationId: org.id } });
    expect(sub.status).toBe('EXPIRED');

    await expect(f.app.container.services.creditService.assertAvailable(org.id, 'voice_tts', 1)).rejects.toMatchObject({
      status: 402,
      response: { code: 'TRIAL_EXPIRED', message: TRIAL_EXPIRED_MESSAGE },
    });
  });

  it('blocks employees from accessing billing and subscription endpoints', async () => {
    await f.http.get('/api/subscription/current').set(asOrg(employee.token)).expect(403);
    await f.http.post('/api/subscription/create').set(asOrg(employee.token)).send({ planKey: 'starter', billingCycle: 'MONTHLY' }).expect(403);
    await f.http.post('/api/subscription/cancel').set(asOrg(employee.token)).expect(403);
  });

  it('creates a Razorpay subscription, verifies checkout signature, activates plan, and handles webhooks idempotently', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const periodEndSec = nowSec + 30 * 86400;

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.endsWith('/plans') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'plan_rzp_starter_1' }), { status: 200 });
      }
      if (target.endsWith('/subscriptions') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'sub_RzpTest12345', status: 'created', plan_id: 'plan_rzp_starter_1' }), { status: 200 });
      }
      if (target.includes('/subscriptions/sub_RzpTest12345') && init?.method === 'GET') {
        return new Response(
          JSON.stringify({
            id: 'sub_RzpTest12345',
            status: 'active',
            plan_id: 'plan_rzp_starter_1',
            customer_id: 'cust_rzp_1',
            current_start: nowSec,
            current_end: periodEndSec,
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ error: { description: 'unexpected call' } }), { status: 400 });
    }) as typeof fetch;

    const createRes = await f.http
      .post('/api/subscription/create')
      .set(asOrg(f.owner.token))
      .send({ planKey: 'starter', billingCycle: 'MONTHLY' })
      .expect(200);

    expect(createRes.body.data).toMatchObject({
      status: 'checkout_required',
      checkout: { provider: 'razorpay', keyId: 'rzp_test_key123', subscriptionId: 'sub_RzpTest12345', planKey: 'starter', amount: 99900, currency: 'INR' },
    });
    expect(JSON.stringify(createRes.body)).not.toContain('rzp_test_secret_456');

    // Invalid signature rejected
    await f.http
      .post('/api/subscription/verify')
      .set(asOrg(f.owner.token))
      .send({ razorpay_payment_id: 'pay_RzpTest12345', razorpay_subscription_id: 'sub_RzpTest12345', razorpay_signature: 'a'.repeat(64) })
      .expect(400);

    // Valid signature activates subscription & allocates 3,000 starter credits
    const validSig = createHmac('sha256', 'rzp_test_secret_456').update('pay_RzpTest12345|sub_RzpTest12345').digest('hex');
    const verifyRes = await f.http
      .post('/api/subscription/verify')
      .set(asOrg(f.owner.token))
      .send({ razorpay_payment_id: 'pay_RzpTest12345', razorpay_subscription_id: 'sub_RzpTest12345', razorpay_signature: validSig })
      .expect(200);

    expect(verifyRes.body.data).toMatchObject({ status: 'active', subscription: { planId: 'starter', status: 'ACTIVE' } });

    const bal = await f.http.get('/api/credits/balance').set(asOrg(f.owner.token)).expect(200);
    expect(bal.body.data).toMatchObject({ planKey: 'starter', allocatedCredits: 3_000, remainingCredits: 3_000 });

    // Feature access control: Starter blocks voiceCloning, whatsapp, bulkCalling
    const planAccess = f.app.container.services.planAccessService;
    await expect(planAccess.assertFeature(f.orgId, 'voiceCloning')).rejects.toMatchObject({ status: 402, response: { code: 'VOICE_CLONING_NOT_IN_PLAN' } });
    await expect(planAccess.assertFeature(f.orgId, 'whatsapp')).rejects.toMatchObject({ status: 402, response: { code: 'WHATSAPP_NOT_IN_PLAN' } });
    await expect(planAccess.assertFeature(f.orgId, 'bulkCalling')).rejects.toMatchObject({ status: 402, response: { code: 'BULK_CALLING_NOT_IN_PLAN' } });

    // Cross-org isolation: another org cannot verify this checkout
    const otherOrg = await f.app.container.services.organizationsService.create(f.owner.userId, { name: 'Other Org' });
    await f.http
      .post('/api/subscription/verify')
      .set(asOrg(f.owner.token, otherOrg.id))
      .send({ razorpay_payment_id: 'pay_RzpTest12345', razorpay_subscription_id: 'sub_RzpTest12345', razorpay_signature: validSig })
      .expect(404);

    // Webhook: invalid signature rejected
    const webhookPayload = JSON.stringify({
      event: 'subscription.charged',
      created_at: nowSec,
      payload: {
        subscription: { entity: { id: 'sub_RzpTest12345', status: 'active', plan_id: 'plan_rzp_starter_1', current_start: nowSec, current_end: periodEndSec } },
        payment: { entity: { id: 'pay_RzpTest67890', amount: 99900, currency: 'INR', method: 'upi' } },
      },
    });
    await f.http.post('/api/webhooks/razorpay').set('Content-Type', 'application/json').set('x-razorpay-signature', 'bad').send(webhookPayload).expect(401);

    // Webhook: valid signature accepted and idempotent on replay
    const whSig = createHmac('sha256', 'rzp_wh_secret_789').update(webhookPayload).digest('hex');
    const wh1 = await f.http
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', whSig)
      .set('x-razorpay-event-id', 'evt_rzp_1')
      .send(webhookPayload)
      .expect(200);
    expect(wh1.body).toEqual({ received: true });

    const wh2 = await f.http
      .post('/api/webhooks/razorpay')
      .set('Content-Type', 'application/json')
      .set('x-razorpay-signature', whSig)
      .set('x-razorpay-event-id', 'evt_rzp_1')
      .send(webhookPayload)
      .expect(200);
    expect(wh2.body).toEqual({ received: true, duplicate: true });
  });

  it('tracks credit usage and rejects when credits are exhausted', async () => {
    const credits = f.app.container.services.creditService;
    await credits.charge({ organizationId: f.orgId, userId: f.owner.userId, feature: 'knowledge_search', units: 1 });
    const usage = await f.http.get('/api/credits/usage?range=daily').set(asOrg(f.owner.token)).expect(200);
    expect(usage.body.data.range).toBe('daily');
    expect(usage.body.data.totalCredits).toBeGreaterThan(0);

    const history = await f.http.get('/api/credits/history').set(asOrg(f.owner.token)).expect(200);
    expect(history.body.data.items.length).toBeGreaterThan(0);

    const wallet = await f.db.creditWallet.findUnique({ where: { organizationId: f.orgId } });
    await f.db.creditWallet.update({
      where: { id: wallet.id },
      data: { usedCredits: wallet.allocatedCredits + wallet.purchasedCredits },
    });
    await expect(credits.assertAvailable(f.orgId, 'knowledge_search', 1)).rejects.toMatchObject({
      status: 402,
      response: { code: 'INSUFFICIENT_CREDITS', message: INSUFFICIENT_CREDITS_MESSAGE },
    });
  });

  it('creates a Stripe subscription checkout, handles webhooks, and upgrades an organization without data loss', async () => {
    const upgradeOrg = await f.app.container.services.organizationsService.create(f.owner.userId, { name: 'Stripe Upgrade Org' });
    await f.app.container.services.creditService.initializeOrganization(upgradeOrg.id, 'free');

    // Free Trial cannot open Stripe checkout
    await f.http
      .post('/api/subscription/create-checkout')
      .set(asOrg(f.owner.token, upgradeOrg.id))
      .send({ planId: 'free' })
      .expect(400);

    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const target = String(url);
      if (target.endsWith('/v1/prices') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'price_stripe_pro_1' }), { status: 200 });
      }
      if (target.endsWith('/v1/checkout/sessions') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ id: 'cs_test_123456', url: 'https://checkout.stripe.com/c/pay/cs_test_123456', status: 'open', payment_status: 'unpaid' }),
          { status: 200 },
        );
      }
      if (target.includes('/v1/subscriptions/sub_stripe_1') && init?.method === 'GET') {
        const nowSec = Math.floor(Date.now() / 1000);
        return new Response(
          JSON.stringify({
            id: 'sub_stripe_1',
            status: 'active',
            customer: 'cus_stripe_1',
            current_period_start: nowSec,
            current_period_end: nowSec + 30 * 86400,
            metadata: { organizationId: upgradeOrg.id, planKey: 'professional', billingCycle: 'MONTHLY' },
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ error: { message: 'unexpected stripe call' } }), { status: 400 });
    }) as typeof fetch;

    const checkoutRes = await f.http
      .post('/api/subscription/create-checkout')
      .set(asOrg(f.owner.token, upgradeOrg.id))
      .send({ planId: 'professional' })
      .expect(200);

    expect(checkoutRes.body.data).toMatchObject({
      success: true,
      checkoutUrl: 'https://checkout.stripe.com/c/pay/cs_test_123456',
      sessionId: 'cs_test_123456',
    });
    expect(JSON.stringify(checkoutRes.body)).not.toContain('sk_test_gavox_123');

    const signStripe = (payload: string) => {
      const ts = Math.floor(Date.now() / 1000);
      const sig = createHmac('sha256', 'whsec_test_gavox_456').update(`${ts}.${payload}`).digest('hex');
      return `t=${ts},v1=${sig}`;
    };

    // Invalid signature rejected
    const failedEvent = JSON.stringify({
      id: 'evt_stripe_fail_1',
      type: 'invoice.payment_failed',
      data: {
        object: {
          id: 'in_fail_1',
          amount_due: 499900,
          currency: 'inr',
          subscription_details: { metadata: { organizationId: upgradeOrg.id, planKey: 'professional', billingCycle: 'MONTHLY' } },
        },
      },
    });
    await f.http.post('/api/webhooks/stripe').set('Content-Type', 'application/json').set('stripe-signature', 't=1,v1=bad').send(failedEvent).expect(401);

    // Failed payment does not activate Professional plan
    await f.http.post('/api/webhooks/stripe').set('Content-Type', 'application/json').set('stripe-signature', signStripe(failedEvent)).send(failedEvent).expect(200);
    const afterFailSub = await f.db.subscription.findUnique({ where: { organizationId: upgradeOrg.id } });
    expect(afterFailSub.planKey).toBe('free');

    // Successful checkout.session.completed upgrades organization & allocates 8,000 Professional credits
    const successEvent = JSON.stringify({
      id: 'evt_stripe_ok_1',
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_123456',
          payment_status: 'paid',
          amount_total: 499900,
          currency: 'inr',
          customer: 'cus_stripe_1',
          subscription: 'sub_stripe_1',
          metadata: { organizationId: upgradeOrg.id, planKey: 'professional', billingCycle: 'MONTHLY' },
        },
      },
    });
    const whOk = await f.http
      .post('/api/webhooks/stripe')
      .set('Content-Type', 'application/json')
      .set('stripe-signature', signStripe(successEvent))
      .send(successEvent)
      .expect(200);
    expect(whOk.body).toEqual({ received: true });

    const upgradedSub = await f.db.subscription.findUnique({ where: { organizationId: upgradeOrg.id } });
    expect(upgradedSub).toMatchObject({ planKey: 'professional', status: 'ACTIVE', provider: 'stripe', providerSubscriptionId: 'sub_stripe_1', providerCustomerId: 'cus_stripe_1' });

    const bal = await f.http.get('/api/credits/balance').set(asOrg(f.owner.token, upgradeOrg.id)).expect(200);
    expect(bal.body.data).toMatchObject({ planKey: 'professional', allocatedCredits: 8_000, remainingCredits: 8_000 });

    // Real-time 15 credits/minute deduction via POST /api/credits/deduct
    const deductRes = await f.http
      .post('/api/credits/deduct')
      .set(asOrg(f.owner.token, upgradeOrg.id))
      .send({ organizationId: upgradeOrg.id, credits: 15, feature: 'voice_call', referenceId: 'call_test_1', description: 'Voice agent call - 1 minute' })
      .expect(200);
    expect(deductRes.body.data).toMatchObject({ totalCredits: 8_000, usedCredits: 15, remainingCredits: 7_985, deducted: 15 });

    // Insufficient credits (< 15) blocks voice call start & deduction
    const w = await f.db.creditWallet.findUnique({ where: { organizationId: upgradeOrg.id } });
    await f.db.creditWallet.update({ where: { id: w.id }, data: { usedCredits: 7_990 } });
    await f.http
      .post('/api/credits/deduct')
      .set(asOrg(f.owner.token, upgradeOrg.id))
      .send({ organizationId: upgradeOrg.id, credits: 15, feature: 'voice_call' })
      .expect(402);
  });
});
