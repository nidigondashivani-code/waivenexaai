import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { allPlans, planLimits } from '#app/constants/billing/plans.js';
import { UsageService } from '#app/services/billing/usage.service.js';
import { AppConfigService } from '#app/config/app-config.service.js';

/**
 * Billing end to end with the manual provider: free trial on first use, plan catalog,
 * upgrade with invoice, coupons, proration on a second change, cancel / resume, period rollover,
 * invoices (detail, HTML / CSV receipts, offline payment), payment methods, usage vs. limits,
 * billing details, RBAC (owner-only billing:manage) and audit / activity.
 */
describe('Billing (e2e, in-memory Prisma, manual provider)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let invoiceId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    manager = await f.member('manager@example.com', 'ADMIN');
    viewer = await f.member('viewer@example.com', 'MEMBER');
  });

  afterAll(async () => {
    await f?.close();
  });

  it('exports the plan catalog and limits helper for other modules', () => {
    expect(allPlans().map((p) => p.id)).toEqual(['free', 'starter', 'professional', 'business', 'enterprise']);
    expect(planLimits('professional')).toMatchObject({ seats: 25, agents: 10, storageGb: 100 });
    expect(planLimits('free')).toMatchObject({ seats: 1, agents: 5, documents: 10, aiCredits: 1000, voiceMinutes: 50 });
    expect(planLimits('unknown')).toEqual(planLimits('free'));
    for (const p of allPlans()) expect(p.prices.INR.yearly).toBeGreaterThanOrEqual(0);
  });

  it('starts every organization on the 2-day free trial', async () => {
    const res = await f.http.get(`${f.base}/billing`).set(f.as(manager.token)).expect(200);
    expect(res.body.subscription).toMatchObject({ planId: 'free', planName: 'Free Trial', status: 'TRIALING', state: 'TRIAL', usable: true, trialDaysRemaining: 2, price: 0, renewsAt: null, autoRenew: false, currency: 'USD' });
    expect(new Date(res.body.subscription.trialEndDate).getTime() - new Date(res.body.subscription.trialStartDate).getTime()).toBe(2 * 86_400_000);
    expect(res.body.provider).toEqual({ name: 'manual', configured: true, hostedCheckout: false });
    const plans = await f.http.get(`${f.base}/billing/plans`).set(f.as(manager.token)).expect(200);
    expect(plans.body.plans.find((p: { id: string }) => p.id === 'starter')).toMatchObject({ monthlyPrice: 1200, yearlyPrice: 12000, current: false, selectable: true });
    expect(plans.body.plans.find((p: { id: string }) => p.id === 'free')).toMatchObject({ current: true, selectable: false, trialDays: 2 });
    expect(plans.body.plans.find((p: { id: string }) => p.id === 'enterprise')).toMatchObject({ custom: true, selectable: false });
  });

  it('restricts billing to managers+ (read) and the owner (manage)', async () => {
    await f.http.get(`${f.base}/billing`).set(f.as(viewer.token)).expect(403);
    await f.http.post(`${f.base}/billing/subscription/change`).set(f.as(admin.token)).send({ planId: 'starter', billingCycle: 'MONTHLY' }).expect(403);
    await f.http.put(`${f.base}/billing/account`).set(f.as(manager.token)).send({ companyName: 'X' }).expect(403);
  });

  it('stores billing details and switches the invoice currency', async () => {
    await f.http.put(`${f.base}/billing/account`).set(f.as(f.owner.token)).send({ billingEmail: 'not-an-email' }).expect(400);
    await f.http.put(`${f.base}/billing/account`).set(f.as(f.owner.token)).send({ currency: 'EUR' }).expect(400);
    const res = await f.http
      .put(`${f.base}/billing/account`)
      .set(f.as(f.owner.token))
      .send({ billingEmail: 'Billing@Acme.com', companyName: 'Acme Corp Pvt Ltd', taxId: '29ABCDE1234F1Z5', city: 'Bengaluru', country: 'in', currency: 'INR' })
      .expect(200);
    expect(res.body).toMatchObject({ billingEmail: 'billing@acme.com', country: 'IN', currency: 'INR' });
    const plans = await f.http.get(`${f.base}/billing/plans`).set(f.as(f.owner.token)).expect(200);
    expect(plans.body.currency).toBe('INR');
    expect(plans.body.plans.find((p: { id: string }) => p.id === 'starter').monthlyPrice).toBe(99900);
  });

  it('validates coupons (expiry, cap, plan, currency)', async () => {
    const now = Date.now();
    await f.db.coupon.create({ data: { code: 'LAUNCH20', percentOff: 20, planKeys: [] } });
    await f.db.coupon.create({ data: { code: 'OLD', percentOff: 50, validUntil: new Date(now - 1000) } });
    await f.db.coupon.create({ data: { code: 'USED', percentOff: 10, maxRedemptions: 1, redemptions: 1 } });
    await f.db.coupon.create({ data: { code: 'GROWTHONLY', percentOff: 10, planKeys: ['professional'] } });
    await f.db.coupon.create({ data: { code: 'FIVEUSD', amountOff: 500, currency: 'USD' } });

    const ok = await f.http.post(`${f.base}/billing/coupons/validate`).set(f.as(manager.token)).send({ code: 'launch20', planId: 'starter', billingCycle: 'MONTHLY' }).expect(200);
    expect(ok.body).toMatchObject({ valid: true, price: 99900, discount: 19980, total: 79920 });
    const code = (c: string, plan = 'starter') =>
      f.http.post(`${f.base}/billing/coupons/validate`).set(f.as(manager.token)).send({ code: c, planId: plan });
    expect((await code('NOPE')).body.code).toBe('COUPON_NOT_FOUND');
    expect((await code('OLD')).body.code).toBe('COUPON_EXPIRED');
    expect((await code('USED')).body.code).toBe('COUPON_EXHAUSTED');
    expect((await code('GROWTHONLY')).body.code).toBe('COUPON_NOT_APPLICABLE');
    expect((await code('FIVEUSD')).body.code).toBe('COUPON_CURRENCY_MISMATCH');
  });

  it('previews and applies an upgrade: invoice issued, coupon redeemed', async () => {
    const preview = await f.http
      .get(`${f.base}/billing/plans/preview?planId=starter&billingCycle=MONTHLY&couponCode=LAUNCH20`)
      .set(f.as(manager.token))
      .expect(200);
    expect(preview.body).toMatchObject({ direction: 'upgrade', price: 99900, credit: 0, discount: 19980, total: 79920, blockers: [] });
    expect(preview.body.note).toContain('LAUNCH20');

    const res = await f.http
      .post(`${f.base}/billing/subscription/change`)
      .set(f.as(f.owner.token))
      .send({ planId: 'starter', billingCycle: 'MONTHLY', couponCode: 'LAUNCH20' })
      .expect(200);
    expect(res.body.status).toBe('applied');
    expect(res.body.subscription).toMatchObject({ planId: 'starter', status: 'ACTIVE', state: 'ACTIVE', seats: 5, couponCode: 'LAUNCH20', cancelAtPeriodEnd: false });
    expect(res.body.invoice).toMatchObject({ status: 'OPEN', currency: 'INR', subtotal: 99900, discount: 19980, total: 79920 });
    expect(res.body.invoice.number).toMatch(/^WN-\d{4}-000001$/);
    invoiceId = res.body.invoice.id;
    expect(f.db.tables.coupon.find((c) => c.code === 'LAUNCH20')!.redemptions).toBe(1);

    await f.http.post(`${f.base}/billing/subscription/change`).set(f.as(f.owner.token)).send({ planId: 'starter', billingCycle: 'MONTHLY' }).expect(409)
      .expect(({ body }) => expect(body.code).toBe('PLAN_UNCHANGED'));
  });

  it('shows invoice detail, downloads HTML / CSV receipts and records an offline payment', async () => {
    const detail = await f.http.get(`${f.base}/billing/invoices/${invoiceId}`).set(f.as(manager.token)).expect(200);
    expect(detail.body.lineItems[0]).toMatchObject({ quantity: 1, unitAmount: 99900, amount: 99900 });
    expect(detail.body.lineItems[0].description).toContain('Starter plan');

    const html = await f.http.get(`${f.base}/billing/invoices/${invoiceId}/download`).set(f.as(manager.token)).expect(200);
    expect(html.headers['content-type']).toContain('text/html');
    expect(html.headers['content-disposition']).toContain('.html');
    expect(html.text).toContain('Acme Corp Pvt Ltd');
    expect(html.text).toContain('29ABCDE1234F1Z5');
    const csv = await f.http.get(`${f.base}/billing/invoices/${invoiceId}/download?format=csv`).set(f.as(manager.token)).expect(200);
    expect(csv.text).toContain('Description,Quantity,Unit price (INR),Amount (INR)');
    expect(csv.text).toContain('Total,,,799.20');

    await f.http.post(`${f.base}/billing/invoices/${invoiceId}/pay`).set(f.as(manager.token)).send({}).expect(403);
    const paid = await f.http.post(`${f.base}/billing/invoices/${invoiceId}/pay`).set(f.as(f.owner.token)).send({ reference: 'NEFT 12345' }).expect(200);
    expect(paid.body).toMatchObject({ status: 'PAID', payments: [{ status: 'SUCCEEDED', amount: 79920, providerRef: 'NEFT 12345' }] });
    await f.http.post(`${f.base}/billing/invoices/${invoiceId}/pay`).set(f.as(f.owner.token)).send({}).expect(409);

    const list = await f.http.get(`${f.base}/billing/invoices?status=PAID`).set(f.as(manager.token)).expect(200);
    expect(list.body.total).toBe(1);
    const payments = await f.http.get(`${f.base}/billing/payments`).set(f.as(manager.token)).expect(200);
    expect(payments.body.items[0]).toMatchObject({ invoiceNumber: expect.stringMatching(/^WN-/), status: 'SUCCEEDED' });
  });

  it('prorates a mid-period upgrade with a credit for the paid, unused time', async () => {
    const sub = f.db.tables.subscription.find((s) => s.organizationId === f.orgId)!;
    // Pretend half of the (paid) period has passed.
    const span = sub.currentPeriodEnd.getTime() - sub.currentPeriodStart.getTime();
    sub.currentPeriodStart = new Date(Date.now() - span / 2);
    sub.currentPeriodEnd = new Date(Date.now() + span / 2);
    const invoice = f.db.tables.invoice.find((i) => i.id === invoiceId)!;
    invoice.periodStart = sub.currentPeriodStart;

    const res = await f.http.post(`${f.base}/billing/subscription/change`).set(f.as(f.owner.token)).send({ planId: 'professional', billingCycle: 'YEARLY' }).expect(200);
    expect(res.body.quote.direction).toBe('upgrade');
    expect(res.body.quote.credit).toBeGreaterThan(49000);
    expect(res.body.quote.credit).toBeLessThan(50500);
    expect(res.body.quote.lineItems.map((l: { description: string }) => l.description)).toEqual([
      expect.stringContaining('Professional plan, yearly'),
      'Unused time on Starter plan',
    ]);
    expect(res.body.invoice.total).toBe(4999000 - res.body.quote.credit);
    expect(res.body.subscription).toMatchObject({ planId: 'professional', billingCycle: 'YEARLY', seats: 25 });
  });

  it('blocks downgrades the organization does not fit into', async () => {
    await f.member('extra1@example.com', 'MEMBER');
    await f.member('extra2@example.com', 'MEMBER');
    const res = await f.http.post(`${f.base}/billing/subscription/change`).set(f.as(f.owner.token)).send({ planId: 'starter', billingCycle: 'MONTHLY' }).expect(409);
    expect(res.body.code).toBe('SEAT_LIMIT_EXCEEDED');
    expect(res.body.message).toContain('6');
  });

  it('never sells the trial or a custom plan through a plan change', async () => {
    const change = (planId: string) => f.http.post(`${f.base}/billing/subscription/change`).set(f.as(f.owner.token)).send({ planId, billingCycle: 'MONTHLY' });
    expect((await change('free').expect(400)).body.code).toBe('TRIAL_NOT_AVAILABLE');
    expect((await change('enterprise').expect(400)).body.code).toBe('CONTACT_SALES');
    expect((await change('nope').expect(400)).body.code).toBe('PLAN_NOT_FOUND');
  });

  it('cancels at period end, resumes, and expires when the canceled period ends', async () => {
    const canceled = await f.http.post(`${f.base}/billing/subscription/cancel`).set(f.as(f.owner.token)).expect(200);
    expect(canceled.body).toMatchObject({ cancelAtPeriodEnd: true, renewsAt: null, autoRenew: false, planId: 'professional' });
    await f.http.post(`${f.base}/billing/subscription/cancel`).set(f.as(f.owner.token)).expect(409);
    const resumed = await f.http.post(`${f.base}/billing/subscription/resume`).set(f.as(f.owner.token)).expect(200);
    expect(resumed.body.cancelAtPeriodEnd).toBe(false);
    await f.http.post(`${f.base}/billing/subscription/resume`).set(f.as(f.owner.token)).expect(409);

    await f.http.post(`${f.base}/billing/subscription/cancel`).set(f.as(f.owner.token)).expect(200);
    const sub = f.db.tables.subscription.find((s) => s.organizationId === f.orgId)!;
    sub.currentPeriodEnd = new Date(Date.now() - 1000);
    const after = await f.http.get(`${f.base}/billing`).set(f.as(f.owner.token)).expect(200);
    expect(after.body.subscription).toMatchObject({ planId: 'professional', cancelAtPeriodEnd: false, status: 'EXPIRED', state: 'EXPIRED', usable: false, restriction: { code: 'SUBSCRIPTION_EXPIRED' } });
  });

  it('renews paid plans with an invoice and flags overdue invoices as PAST_DUE', async () => {
    const sub = f.db.tables.subscription.find((s) => s.organizationId === f.orgId)!;
    Object.assign(sub, { planKey: 'starter', status: 'ACTIVE', billingCycle: 'MONTHLY', couponCode: null, currentPeriodEnd: new Date(Date.now() - 1000) });
    const before = f.db.tables.invoice.length;
    const res = await f.http.get(`${f.base}/billing`).set(f.as(f.owner.token)).expect(200);
    expect(res.body.subscription.planId).toBe('starter');
    expect(new Date(res.body.subscription.currentPeriodEnd).getTime()).toBeGreaterThan(Date.now());
    expect(f.db.tables.invoice.length).toBe(before + 1);
    const renewal = f.db.tables.invoice[f.db.tables.invoice.length - 1]!;
    expect(renewal.lineItems[0].description).toContain('renewal');

    renewal.dueAt = new Date(Date.now() - 1000);
    const pastDue = await f.http.get(`${f.base}/billing`).set(f.as(f.owner.token)).expect(200);
    expect(pastDue.body.subscription.status).toBe('PAST_DUE');
    await f.http.post(`${f.base}/billing/invoices/${renewal.id}/pay`).set(f.as(f.owner.token)).send({}).expect(200);
    const active = await f.http.get(`${f.base}/billing`).set(f.as(f.owner.token)).expect(200);
    expect(active.body.subscription.status).toBe('ACTIVE');
  });

  it('manages tokenised payment methods (default promotion on delete)', async () => {
    await f.http.post(`${f.base}/billing/payment-methods`).set(f.as(f.owner.token))
      .send({ type: 'card', providerRef: 'pm_123', last4: '42' }).expect(400);
    await f.http.post(`${f.base}/billing/payment-methods`).set(f.as(f.owner.token))
      .send({ type: 'card', providerRef: 'pm_123', brand: 'visa', last4: '4242', expMonth: 1, expYear: 2020 }).expect(400)
      .expect(({ body }) => expect(body.code).toBe('CARD_EXPIRED'));
    await f.http.post(`${f.base}/billing/payment-methods`).set(f.as(f.owner.token))
      .send({ type: 'card', providerRef: 'pm_123', number: '4242424242424242' }).expect(400);
    const a = await f.http.post(`${f.base}/billing/payment-methods`).set(f.as(f.owner.token))
      .send({ type: 'card', providerRef: 'pm_visa', brand: 'Visa', last4: '4242', expMonth: 12, expYear: 2035, holderName: 'Olivia Owner' }).expect(201);
    expect(a.body).toMatchObject({ isDefault: true, label: 'Visa •••• 4242', expired: false });
    expect(a.body.providerRef).toBeUndefined();
    const b = await f.http.post(`${f.base}/billing/payment-methods`).set(f.as(f.owner.token))
      .send({ type: 'upi', providerRef: 'token_upi_1' }).expect(201);
    expect(b.body.isDefault).toBe(false);
    const list = await f.http.post(`${f.base}/billing/payment-methods/${b.body.id}/default`).set(f.as(f.owner.token)).expect(200);
    expect(list.body.items.map((m: { id: string; isDefault: boolean }) => [m.id, m.isDefault])).toEqual([[b.body.id, true], [a.body.id, false]]);
    await f.http.delete(`${f.base}/billing/payment-methods/${b.body.id}`).set(f.as(f.owner.token)).expect(200);
    const after = await f.http.get(`${f.base}/billing/payment-methods`).set(f.as(manager.token)).expect(200);
    expect(after.body.items).toEqual([expect.objectContaining({ id: a.body.id, isDefault: true })]);
  });

  it('reports usage against the plan limits', async () => {
    const usage = f.app.get(UsageService);
    await usage.increment(f.orgId, 'ai_credits', 1500);
    await usage.increment(f.orgId, 'voice_minutes', 25);
    await f.db.storedFile.create({
      data: { organizationId: f.orgId, name: 'a.pdf', mimeType: 'application/pdf', size: 1024 ** 3, storageKey: 'k1', checksum: 'x' },
    });
    await f.db.storedFile.create({
      data: { organizationId: f.orgId, name: 'b.pdf', mimeType: 'application/pdf', size: 999, storageKey: 'k2', checksum: 'y', deletedAt: new Date() },
    });
    const res = await f.http.get(`${f.base}/billing/usage`).set(f.as(manager.token)).expect(200);
    const by = Object.fromEntries(res.body.metrics.map((m: { key: string }) => [m.key, m]));
    expect(by.seats).toMatchObject({ used: 6, limit: 5, exceeded: true });
    expect(by.storage).toMatchObject({ used: 1024 ** 3, limit: 10 * 1024 ** 3, percent: 10 });
    expect(by.ai_credits).toMatchObject({ used: 1500, limit: 3000, percent: 50, exceeded: false });
    expect(by.voice_minutes).toMatchObject({ used: 25, limit: 500 });
    expect(Object.keys(by)).toEqual(['seats', 'storage', 'ai_credits', 'voice_minutes', 'whatsapp_messages', 'api_calls']);
  });

  it('records audit and activity for billing changes', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.organizationId === f.orgId && a.module === 'billing');
    expect(audits.map((a) => a.entityType)).toEqual(expect.arrayContaining(['Subscription', 'Invoice', 'Payment', 'PaymentMethod', 'BillingAccount']));
    const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId).map((a) => a.action);
    expect(activity).toEqual(expect.arrayContaining([
      'billing.subscription_updated', 'billing.invoice_created', 'billing.invoice_paid', 'billing.subscription_canceled', 'billing.subscription_expired',
      'billing.subscription_resumed', 'billing.payment_method_added', 'billing.account_updated',
    ]));
  });
});

/**
 * Hosted checkout (Stripe): the plan changes only after the dashboard confirms the session, which the
 * API re-reads from Stripe with its secret key; it must belong to the organization, be paid, and is
 * applied once.
 */
describe('Billing (e2e, Stripe checkout)', () => {
  let f: FoundationApp;
  const sessions = new Map<string, Record<string, unknown>>();
  let created: URLSearchParams | null = null;

  beforeAll(async () => {
    f = await createFoundationApp();
    // The validated config is loaded once per process, so select the gateway on the config service.
    const original = AppConfigService.prototype.optional;
    jest.spyOn(AppConfigService.prototype, 'optional').mockImplementation(function (this: AppConfigService, name: string) {
      if (name === 'BILLING_PROVIDER') return 'stripe';
      if (name === 'STRIPE_SECRET_KEY') return ['sk', 'test', 'dummyplaceholder'].join('_');
      return original.call(this, name);
    });
    jest.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url === 'https://api.stripe.com/v1/checkout/sessions' && init?.method === 'POST') {
        created = new URLSearchParams(String(init.body));
        return new Response(JSON.stringify({ id: 'cs_test_123', url: 'https://checkout.stripe.com/c/pay/cs_test_123', expires_at: 2_000_000_000 }), { status: 200 });
      }
      const m = url.match(/^https:\/\/api\.stripe\.com\/v1\/checkout\/sessions\/(\w+)$/);
      if (m && sessions.has(m[1]!)) return new Response(JSON.stringify(sessions.get(m[1]!)), { status: 200 });
      return new Response(JSON.stringify({ error: { message: 'No such checkout.session' } }), { status: 404 });
    });
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await f?.close();
  });

  it('returns a hosted checkout and applies the plan only once the paid session is confirmed', async () => {
    const res = await f.http.post(`${f.base}/billing/subscription/change`).set(f.as(f.owner.token))
      .send({ planId: 'starter', billingCycle: 'MONTHLY' }).expect(200);
    expect(res.body).toMatchObject({ status: 'checkout_required', checkout: { provider: 'stripe', id: 'cs_test_123' }, subscription: null });
    expect(created!.get('success_url')).toMatch(/checkout=success&provider=stripe&session_id=\{CHECKOUT_SESSION_ID\}$/);
    expect(created!.get('metadata[organizationId]')).toBe(f.orgId);
    // Still on the trial until the payment is confirmed
    expect((await f.http.get(`${f.base}/billing`).set(f.as(f.owner.token)).expect(200)).body.subscription.planId).toBe('free');

    sessions.set('cs_test_123', {
      id: 'cs_test_123', payment_status: 'unpaid', amount_total: 1200, currency: 'usd',
      metadata: { organizationId: f.orgId, planId: 'starter', cycle: 'MONTHLY' },
    });
    await f.http.post(`${f.base}/billing/checkout/confirm`).set(f.as(f.owner.token)).send({ sessionId: 'cs_test_123' }).expect(409)
      .expect(({ body }) => expect(body.code).toBe('CHECKOUT_NOT_PAID'));

    sessions.set('cs_test_other', {
      id: 'cs_test_other', payment_status: 'paid', amount_total: 1200, currency: 'usd',
      metadata: { organizationId: '00000000-0000-4000-8000-000000000000', planId: 'professional', cycle: 'MONTHLY' },
    });
    await f.http.post(`${f.base}/billing/checkout/confirm`).set(f.as(f.owner.token)).send({ sessionId: 'cs_test_other' }).expect(404)
      .expect(({ body }) => expect(body.code).toBe('CHECKOUT_NOT_FOUND'));
    await f.http.post(`${f.base}/billing/checkout/confirm`).set(f.as(f.owner.token)).send({ sessionId: '../x' }).expect(400);

    sessions.set('cs_test_123', { ...sessions.get('cs_test_123')!, payment_status: 'paid' });
    const ok = await f.http.post(`${f.base}/billing/checkout/confirm`).set(f.as(f.owner.token)).send({ sessionId: 'cs_test_123' }).expect(200);
    expect(ok.body.status).toBe('applied');
    expect(ok.body.subscription).toMatchObject({ planId: 'starter', status: 'ACTIVE', provider: 'stripe' });
    expect(ok.body.invoice).toMatchObject({ status: 'PAID', total: 1200, currency: 'USD' });
    const payments = await f.http.get(`${f.base}/billing/payments`).set(f.as(f.owner.token)).expect(200);
    expect(payments.body.items).toEqual([expect.objectContaining({ amount: 1200, status: 'SUCCEEDED', provider: 'stripe', providerRef: 'cs_test_123' })]);

    const again = await f.http.post(`${f.base}/billing/checkout/confirm`).set(f.as(f.owner.token)).send({ sessionId: 'cs_test_123' }).expect(200);
    expect(again.body.status).toBe('already_applied');
    expect(f.db.tables.invoice.filter((i) => i.organizationId === f.orgId)).toHaveLength(1);
  });
});
