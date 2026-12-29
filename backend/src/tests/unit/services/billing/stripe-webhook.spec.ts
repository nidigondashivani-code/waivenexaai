import { createHmac } from 'node:crypto';
import { StripeSubscriptionService } from '#app/services/billing/stripe-subscription.service.js';
import { StripeGateway } from '#app/services/billing/providers/stripe-gateway.js';

const SECRET = 'whsec_test_secret';
const sign = (raw: string) => {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${createHmac('sha256', SECRET).update(`${t}.${raw}`).digest('hex')}`;
};

function setup() {
  const rows: any[] = [
    { id: 'tx1', organizationId: 'org1', provider: 'stripe', razorpaySubscriptionId: 'cs_1', eventType: 'stripe.checkout.created', status: 'CREATED', amount: 300000, currency: 'INR', eventId: null, metadata: {} },
  ];
  const sub: any = { id: 'sub1', organizationId: 'org1', planKey: 'free', status: 'TRIALING', billingCycle: 'MONTHLY', providerSubscriptionId: null };
  const calls = { activate: [] as any[], startPeriod: 0 };
  const billing: any = {
    ensureSubscription: async () => sub,
    findByGatewaySubscription: async () => sub,
    activateFromGateway: async (_o: string, a: any) => {
      calls.activate.push(a);
      Object.assign(sub, { planKey: a.planKey, status: 'ACTIVE', providerSubscriptionId: a.providerSubscriptionId });
      return { ...sub, currentPeriodStart: a.periodStart, currentPeriodEnd: a.periodEnd };
    },
    setGatewayStatus: async (_o: string, status: string) => {
      sub.status = status;
      return sub;
    },
  };
  const credits: any = {
    ensurePlans: async () => undefined,
    startPeriod: async () => {
      calls.startPeriod++;
    },
  };
  const transactions: any = {
    findByEventId: async (id: string) => rows.find((r) => r.eventId === id) ?? null,
    findStripeCheckout: async (_o: string, s: string) => rows.find((r) => r.razorpaySubscriptionId === s && r.eventType === 'stripe.checkout.created') ?? null,
    update: async (id: string, d: any) => Object.assign(rows.find((r) => r.id === id), d),
    create: async (d: any) => {
      if (d.eventId && rows.some((r) => r.eventId === d.eventId)) throw Object.assign(new Error('unique'), { code: 'P2002' });
      const row = { id: `tx${rows.length + 1}`, ...d };
      rows.push(row);
      return row;
    },
  };
  const audit: any = { created: async () => undefined, updated: async () => undefined };
  const config: any = { optional: (k: string) => (k === 'STRIPE_WEBHOOK_SECRET' ? SECRET : undefined) };
  const gateway = new StripeGateway(config);
  (gateway as any).retrieveSubscription = async () => ({
    id: 'sub_s1',
    status: 'active',
    customerId: 'cus_1',
    currentPeriodStart: new Date('2026-12-01T00:00:00Z'),
    currentPeriodEnd: new Date('2027-01-01T00:00:00Z'),
    metadata: {},
  });
  const svc = new StripeSubscriptionService(billing, credits, gateway, transactions, audit, config);
  return { svc, rows, sub, calls };
}

const completed = (id: string) =>
  JSON.stringify({
    id,
    type: 'checkout.session.completed',
    data: {
      object: {
        id: 'cs_1',
        payment_status: 'paid',
        amount_total: 300000,
        currency: 'inr',
        customer: 'cus_1',
        subscription: 'sub_s1',
        payment_intent: 'pi_1',
        metadata: { organizationId: 'org1', planKey: 'starter', planId: 'p1', userId: 'u1', billingCycle: 'MONTHLY' },
      },
    },
  });

describe('Stripe webhook activation', () => {
  it('rejects a bad signature without touching anything', async () => {
    const { svc, calls } = setup();
    const raw = completed('evt_1');
    await expect(svc.handleWebhook(Buffer.from(raw), 't=1,v1=deadbeef')).rejects.toThrow('Invalid Stripe webhook signature');
    expect(calls.activate).toHaveLength(0);
  });

  it('settles the pending checkout row, activates the plan and allocates credits once', async () => {
    const { svc, rows, sub, calls } = setup();
    const raw = completed('evt_1');
    await svc.handleWebhook(Buffer.from(raw), sign(raw));
    expect(sub).toMatchObject({ planKey: 'starter', status: 'ACTIVE' });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: 'CAPTURED', razorpayPaymentId: 'pi_1', eventId: 'evt_1' });
    expect(rows[0].metadata).toMatchObject({ stripeCustomerId: 'cus_1', stripeSubscriptionId: 'sub_s1', stripePaymentIntentId: 'pi_1' });
    expect(calls.startPeriod).toBe(1);

    // Stripe retries the same event: nothing more happens.
    const again = await svc.handleWebhook(Buffer.from(raw), sign(raw));
    expect(again).toMatchObject({ duplicate: true });
    expect(calls.startPeriod).toBe(1);
    expect(rows).toHaveLength(1);
  });

  it('invoice.paid finds the organization through the subscription id and marks a failed invoice PAST_DUE', async () => {
    const { svc, sub, calls } = setup();
    const paid = JSON.stringify({
      id: 'evt_2',
      type: 'invoice.paid',
      data: { object: { id: 'in_1', customer: 'cus_1', amount_paid: 300000, currency: 'inr', billing_reason: 'subscription_cycle', parent: { subscription_details: { subscription: 'sub_s1', metadata: {} } }, lines: { data: [{ period: { start: 1_796_083_200, end: 1_798_761_600 } }] } } },
    });
    await svc.handleWebhook(Buffer.from(paid), sign(paid));
    expect(calls.activate[0]).toMatchObject({ providerSubscriptionId: 'sub_s1', payment: { amount: 300000 } });
    const failed = JSON.stringify({ id: 'evt_3', type: 'invoice.payment_failed', data: { object: { id: 'in_2', customer: 'cus_1', amount_due: 300000, currency: 'inr', subscription: 'sub_s1' } } });
    await svc.handleWebhook(Buffer.from(failed), sign(failed));
    expect(sub.status).toBe('PAST_DUE');
  });
});
