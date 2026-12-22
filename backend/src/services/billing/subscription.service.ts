import { BadRequestException, ConflictException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { paginated } from '#app/dto/common/pagination.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import { getPlan, TRIAL_PLAN_ID, type BillingCycleName } from '#app/constants/billing/plans.js';
import type { AuditService } from '#app/services/audit/audit.service.js';
import type { PaymentTransaction, PaymentTransactionsRepository } from '#app/repositories/billing/payment-transactions.repository.js';
import type { Subscription } from '#app/repositories/billing/billing.repository.js';
import { addMonths, type BillingService } from './billing.service.js';
import type { CreditService } from './credit.service.js';
import type { BillingProviderFactory } from './providers/billing-providers.js';
import { toRazorpaySubscription, type RazorpayGateway, type RazorpaySubscription } from './providers/razorpay-gateway.js';

const MODULE = 'billing';
/** Number of charges a Razorpay subscription is created for (5 years); it can be canceled any time. */
const TOTAL_COUNT: Record<BillingCycleName, number> = { MONTHLY: 60, YEARLY: 5 };

export interface SubscriptionActor {
  userId: string;
  email: string | null;
  name: string | null;
}

export interface CreateSubscriptionInput {
  planKey: string;
  billingCycle?: BillingCycleName;
}

interface GatewayPayment {
  amount: number;
  currency: string;
  reference: string;
  methodLabel: string | null;
}

const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

function transactionView(t: PaymentTransaction) {
  return {
    id: t.id,
    subscriptionId: t.subscriptionId,
    provider: t.provider,
    razorpayPaymentId: t.razorpayPaymentId,
    razorpaySubscriptionId: t.razorpaySubscriptionId,
    event: t.eventType,
    planKey: t.planKey,
    planName: t.planKey ? getPlan(t.planKey)?.name ?? t.planKey : null,
    billingCycle: t.billingCycle,
    amount: t.amount,
    currency: t.currency,
    status: t.status,
    paymentMethod: t.paymentMethod,
    failureReason: t.failureReason,
    timestamp: t.createdAt,
  };
}

/**
 * The subscription a customer sees: the free trial, buying a plan through Razorpay Subscriptions,
 * upgrading, canceling, and the Razorpay webhook that keeps it all in step with what was paid.
 * A plan is only ever activated from a verified source: a checkout signature or a signed webhook.
 * With another BILLING_PROVIDER (manual, stripe) buying a plan goes through `BillingService.changePlan`.
 */
export class SubscriptionService {
  private readonly logger = new Logger('Subscription');

  constructor(
    private readonly billing: BillingService,
    private readonly credits: CreditService,
    private readonly razorpay: RazorpayGateway,
    private readonly transactions: PaymentTransactionsRepository,
    private readonly providers: BillingProviderFactory,
    private readonly audit: AuditService,
  ) {}

  // ── Plans (public) ──────────────────────────────────────────────────────

  /** The plans on offer, as stored in the database. No account needed (pricing page). */
  async plans() {
    const plans = (await this.credits.plans()).filter((p) => p.active);
    return {
      currency: 'INR',
      plans: plans.map((p) => ({
        id: p.id,
        key: p.key,
        name: p.name,
        description: p.description,
        price: p.price,
        yearlyPrice: p.yearlyPrice ?? p.price * 10,
        currency: p.currency,
        billingCycle: p.billingCycle,
        duration: p.trialDays > 0 ? `${p.trialDays} Days` : 'Monthly',
        trialDays: p.trialDays,
        isTrial: p.key === TRIAL_PLAN_ID,
        customPricing: p.customPricing,
        stripePriceId: p.stripePriceId ?? null,
        credits: p.monthlyCredits,
        monthlyCredits: p.monthlyCredits,
        voiceMinutes: p.voiceMinutes,
        maxUsers: p.maxUsers,
        maxAgents: p.maxAgents,
        maxDocuments: p.maxDocuments,
        storageGb: p.storageGb,
        features: p.features,
        limitations: p.limitations,
        voiceCloningEnabled: p.voiceCloningEnabled,
        whatsappEnabled: p.whatsappEnabled,
        multipleAgentsEnabled: p.multipleAgentsEnabled,
        bulkCallingEnabled: p.bulkCallingEnabled,
        automationEnabled: p.automationEnabled,
        apiAccessEnabled: p.apiAccessEnabled,
        recommended: p.recommended,
        sortOrder: p.sortOrder,
      })),
    };
  }

  // ── Current subscription ────────────────────────────────────────────────

  async current(organizationId: string) {
    await this.credits.ensurePlans();
    const sub = await this.billing.ensureSubscription(organizationId);
    const [currency, wallet] = await Promise.all([this.billing.currency(organizationId), this.credits.wallet(organizationId)]);
    const provider = this.providers.get();
    const view = this.billing.subscriptionView(sub, currency);
    // A checkout was opened in the last half hour and its payment has not arrived: the plan is not active yet.
    const pending = await this.transactions.openCheckout(organizationId, new Date(Date.now() - 30 * 60_000));
    return {
      subscription: { ...view, paymentPending: !!pending, state: pending && !view.usable ? ('PAYMENT_PENDING' as const) : view.state },
      credits: {
        allocated: wallet.allocatedCredits,
        purchased: wallet.purchasedCredits,
        used: wallet.usedCredits,
        remaining: wallet.remainingCredits,
        percentUsed: wallet.percentUsed,
        periodEnd: wallet.periodEnd,
      },
      gateway: {
        provider: provider.name,
        configured: provider.name === 'razorpay' ? this.razorpay.configured : provider.configured,
        /** Razorpay's public key id for Checkout; null with other providers */
        razorpayKeyId: provider.name === 'razorpay' ? this.razorpay.keyId ?? null : null,
      },
    };
  }

  // ── Create / upgrade ────────────────────────────────────────────────────

  /**
   * Starts a subscription. The trial plan never touches the gateway. A paid plan with Razorpay
   * returns what Razorpay Checkout needs; the plan becomes active once the payment is verified
   * (`verify`) or the webhook arrives, whichever is first.
   */
  async create(organizationId: string, actor: SubscriptionActor, input: CreateSubscriptionInput) {
    await this.credits.ensurePlans();
    const cycle: BillingCycleName = input.billingCycle ?? 'MONTHLY';
    const plan = getPlan(input.planKey);
    if (!plan || !plan.active) throw new NotFoundException({ message: 'Subscription plan not found', code: 'PLAN_NOT_FOUND' });
    const sub = await this.billing.ensureSubscription(organizationId);
    const currency = await this.billing.currency(organizationId);

    if (plan.id === TRIAL_PLAN_ID) {
      // The trial began when the organization was created: nothing to pay, nothing to call.
      if (sub.planKey === TRIAL_PLAN_ID && sub.status === 'TRIALING') {
        return { status: 'trial_active' as const, checkout: null, subscription: this.billing.subscriptionView(sub, currency) };
      }
      throw new ConflictException({ message: 'The free trial has already been used. Choose a paid plan.', code: 'TRIAL_ALREADY_USED' });
    }

    if (this.providers.get().name !== 'razorpay') {
      return this.billing.changePlan(organizationId, { planId: plan.id, billingCycle: cycle }, actor.email);
    }

    // Same checks as any plan change: custom or unchanged plans and downgrades that do not fit.
    const quote = await this.billing.previewChange(organizationId, plan.id, cycle);
    if (quote.blockers.length) {
      throw new ConflictException({ message: quote.blockers.map((b) => b.message).join(' '), code: quote.blockers[0]!.code, details: { blockers: quote.blockers } });
    }
    const amount = cycle === 'YEARLY' ? plan.prices.INR.yearly : plan.prices.INR.monthly;
    const gatewayPlanId = await this.gatewayPlan(plan.id, cycle, amount);
    const created = await this.razorpay.createSubscription({
      planId: gatewayPlanId,
      totalCount: TOTAL_COUNT[cycle],
      notes: { organizationId, planKey: plan.id, billingCycle: cycle },
    });
    const tx = await this.transactions.create({
      organizationId,
      subscriptionId: sub.id,
      provider: 'razorpay',
      razorpaySubscriptionId: created.id,
      eventType: 'checkout.created',
      planKey: plan.id,
      billingCycle: cycle,
      amount,
      currency: 'INR',
      status: 'CREATED',
      metadata: { requestedById: actor.userId, gatewayPlanId, previousPlanKey: sub.planKey },
    });
    await this.audit.created(MODULE, 'PaymentTransaction', transactionView(tx), organizationId);
    return {
      status: 'checkout_required' as const,
      checkout: {
        provider: 'razorpay' as const,
        /** Public key id (never the secret) */
        keyId: this.razorpay.keyId!,
        subscriptionId: created.id,
        planKey: plan.id,
        planName: plan.name,
        billingCycle: cycle,
        amount,
        currency: 'INR',
        name: 'GAVOX AI',
        description: `${plan.name} plan, ${cycle === 'YEARLY' ? 'yearly' : 'monthly'}`,
        prefill: { email: actor.email, name: actor.name },
      },
      subscription: this.billing.subscriptionView(sub, currency),
    };
  }

  /** The plan's id at Razorpay, created the first time the plan is sold at this price. */
  private async gatewayPlan(planKey: string, cycle: BillingCycleName, amount: number): Promise<string> {
    const row = await this.credits.planRow(planKey);
    if (!row) throw new NotFoundException({ message: 'Subscription plan not found', code: 'PLAN_NOT_FOUND' });
    const existing = cycle === 'YEARLY' ? row.razorpayYearlyPlanId : row.razorpayPlanId;
    if (existing) return existing;
    if (amount <= 0) throw new BadRequestException({ message: `${row.name} has no price to charge`, code: 'PLAN_NOT_PURCHASABLE' });
    const id = await this.razorpay.createPlan({
      name: `GAVOX AI ${row.name}`,
      description: row.description ?? row.name,
      amount,
      currency: 'INR',
      period: cycle === 'YEARLY' ? 'yearly' : 'monthly',
      planKey,
    });
    await this.credits.saveGatewayPlanId(planKey, cycle, id);
    return id;
  }

  /**
   * After Razorpay Checkout succeeds in the browser. The three values are only trusted once the
   * signature matches (computed with the key secret) and the subscription is one this organization
   * opened; its state is then read from Razorpay, never from the browser.
   */
  async verify(organizationId: string, input: { razorpay_payment_id: string; razorpay_subscription_id: string; razorpay_signature: string }) {
    const checkout = await this.transactions.findCheckout(input.razorpay_subscription_id);
    if (!checkout || checkout.organizationId !== organizationId) {
      throw new NotFoundException({ message: 'Checkout not found', code: 'CHECKOUT_NOT_FOUND' });
    }
    if (!this.razorpay.verifyCheckoutSignature(input.razorpay_payment_id, input.razorpay_subscription_id, input.razorpay_signature)) {
      await this.log(checkout, { eventType: 'checkout.signature_rejected', status: 'FAILED', failureReason: 'Signature mismatch' });
      throw new BadRequestException({ message: 'The payment signature is not valid', code: 'INVALID_PAYMENT_SIGNATURE' });
    }
    const remote = await this.razorpay.fetchSubscription(input.razorpay_subscription_id);
    const currency = await this.billing.currency(organizationId);
    if (remote.status !== 'active' && remote.status !== 'authenticated') {
      const sub = await this.billing.ensureSubscription(organizationId);
      return { status: 'pending' as const, gatewayStatus: remote.status, subscription: this.billing.subscriptionView(sub, currency) };
    }
    if (!(await this.transactions.findPayment(organizationId, input.razorpay_payment_id))) {
      await this.log(checkout, { eventType: 'checkout.verified', status: 'CAPTURED', razorpayPaymentId: input.razorpay_payment_id, amount: checkout.amount });
    }
    const sub = await this.activate(checkout, remote, { amount: checkout.amount, currency: checkout.currency, reference: input.razorpay_payment_id, methodLabel: 'Razorpay' });
    return { status: 'active' as const, gatewayStatus: remote.status, subscription: this.billing.subscriptionView(sub, currency) };
  }

  /** Same flow as `create`: the new plan replaces the current one when its first payment is verified. */
  upgrade(organizationId: string, actor: SubscriptionActor, input: CreateSubscriptionInput) {
    return this.create(organizationId, actor, input);
  }

  /** Stops renewal: the plan stays until the end of the period that is paid, then expires. */
  async cancel(organizationId: string) {
    const sub = await this.billing.ensureSubscription(organizationId);
    const view = await this.billing.cancel(organizationId);
    if (sub.provider === 'razorpay' && sub.providerSubscriptionId) {
      try {
        await this.razorpay.cancelSubscription(sub.providerSubscriptionId, true);
      } catch (err) {
        // Undo, so what we show matches what Razorpay will keep charging.
        await this.billing.resume(organizationId).catch(() => undefined);
        throw err;
      }
      await this.transactions.create({
        organizationId,
        subscriptionId: sub.id,
        provider: 'razorpay',
        razorpaySubscriptionId: sub.providerSubscriptionId,
        eventType: 'subscription.cancel_requested',
        planKey: sub.planKey,
        billingCycle: sub.billingCycle,
        status: 'CANCELLED',
      });
    }
    return view;
  }

  /** The organization's payment history: date, plan, amount, gateway payment id, status and invoice number. */
  async payments(organizationId: string, q: { page: number; pageSize: number }) {
    const [rows, total] = await this.transactions.page(organizationId, q);
    const invoices = await this.transactions.invoiceNumbers(rows.flatMap((r) => (r.razorpayPaymentId ? [r.razorpayPaymentId] : [])));
    return paginated(rows.map((r) => ({ ...transactionView(r), invoiceNumber: (r.razorpayPaymentId && invoices.get(r.razorpayPaymentId)) || null })), total, q);
  }

  /** Payment history of every organization (platform administrators). */
  async allPayments(q: { page: number; pageSize: number }) {
    const [rows, total] = await this.transactions.pageAll(q);
    const invoices = await this.transactions.invoiceNumbers(rows.flatMap((r) => (r.razorpayPaymentId ? [r.razorpayPaymentId] : [])));
    return paginated(
      rows.map((r) => ({ ...transactionView(r), organization: r.organization, invoiceNumber: (r.razorpayPaymentId && invoices.get(r.razorpayPaymentId)) || null })),
      total,
      q,
    );
  }

  /** Tells owners whose trial ends within a day (once per trial). Returns how many were told. */
  async remindExpiringTrials(): Promise<number> {
    await this.credits.ensurePlans();
    return this.billing.remindExpiringTrials();
  }

  // ── Trial expiry ────────────────────────────────────────────────────────

  /** Marks finished trials (and canceled plans past their end) EXPIRED. Returns how many. */
  async expireTrials(): Promise<number> {
    await this.credits.ensurePlans();
    return this.billing.expireDue();
  }

  // ── Razorpay webhook ────────────────────────────────────────────────────

  /**
   * Handles one Razorpay event. The body is only read after its signature matches the webhook
   * secret. Each event is applied once (Razorpay repeats deliveries), and only to the organization
   * that opened the subscription here: nothing in the payload can point it at another one.
   */
  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined, deliveredEventId: string | undefined) {
    if (!this.razorpay.webhookConfigured) {
      throw new ServiceUnavailableException({ message: 'RAZORPAY_WEBHOOK_SECRET is not configured', code: 'WEBHOOK_NOT_CONFIGURED' });
    }
    if (!rawBody || !this.razorpay.verifyWebhookSignature(rawBody, signature)) {
      this.logger.warn('Rejected a Razorpay webhook with a missing or wrong signature');
      throw new UnauthorizedException({ message: 'Invalid webhook signature', code: 'INVALID_WEBHOOK_SIGNATURE' });
    }
    let body: Record<string, unknown>;
    try {
      body = record(JSON.parse(rawBody.toString('utf8')));
    } catch {
      throw new BadRequestException({ message: 'The webhook body is not JSON', code: 'INVALID_WEBHOOK_BODY' });
    }
    await this.credits.ensurePlans();
    const event = typeof body.event === 'string' ? body.event : '';
    const payload = record(body.payload);
    const subEntity = record(record(payload.subscription).entity);
    const payEntity = record(record(payload.payment).entity);
    const remote = subEntity.id ? toRazorpaySubscription(subEntity) : null;
    const paymentId = typeof payEntity.id === 'string' ? payEntity.id : null;
    const gatewaySubscriptionId = remote?.id ?? (typeof payEntity.subscription_id === 'string' ? payEntity.subscription_id : null);
    const eventId = deliveredEventId?.slice(0, 120) || `${event}:${gatewaySubscriptionId ?? paymentId ?? 'none'}:${String(body.created_at ?? '')}`;

    if (await this.transactions.findByEventId(eventId)) return { received: true, duplicate: true };
    const checkout = gatewaySubscriptionId ? await this.transactions.findCheckout(gatewaySubscriptionId) : null;
    if (!checkout) {
      // Not a subscription opened by this server (another product on the same Razorpay account, or a one-off payment).
      this.logger.warn(`Ignored Razorpay event ${event}: no checkout here for ${gatewaySubscriptionId ?? paymentId ?? 'it'}`);
      return { received: true, ignored: true };
    }
    const organizationId = checkout.organizationId;
    const sub = await this.billing.ensureSubscription(organizationId);
    const isCurrent = sub.provider === 'razorpay' && sub.providerSubscriptionId === checkout.razorpaySubscriptionId;
    // An older subscription of this organization must not take over from the one that replaced it.
    const superseded =
      !isCurrent && sub.provider === 'razorpay' && !!sub.providerSubscriptionId && sub.status === 'ACTIVE' &&
      checkout.createdAt.getTime() < sub.currentPeriodStart.getTime();
    const amount = typeof payEntity.amount === 'number' ? payEntity.amount : 0;
    const currency = typeof payEntity.currency === 'string' ? payEntity.currency.toUpperCase() : checkout.currency;
    const method = typeof payEntity.method === 'string' ? payEntity.method : null;
    let status = 'RECEIVED';
    let failureReason: string | null = null;

    switch (event) {
      case 'subscription.created':
        status = 'CREATED';
        break;
      case 'subscription.authenticated':
        status = 'AUTHENTICATED';
        break;
      case 'subscription.activated':
      case 'subscription.charged': {
        const charged = event === 'subscription.charged' && paymentId ? paymentId : null;
        status = charged ? 'CAPTURED' : 'ACTIVE';
        if (!remote || superseded) break;
        await this.activate(checkout, remote, charged ? { amount, currency, reference: charged, methodLabel: method ? `Razorpay (${method})` : 'Razorpay' } : null);
        break;
      }
      case 'subscription.resumed':
        status = 'RESUMED';
        if (isCurrent) await this.billing.setGatewayStatus(organizationId, 'ACTIVE', 'billing.subscription_resumed');
        break;
      case 'subscription.paused':
        status = 'PAUSED';
        if (isCurrent) await this.billing.setGatewayStatus(organizationId, 'PAUSED', 'billing.subscription_paused');
        break;
      case 'subscription.cancelled':
      case 'subscription.completed':
        status = 'CANCELLED';
        if (isCurrent) await this.billing.setGatewayStatus(organizationId, 'CANCELED', 'billing.subscription_canceled', { endsAt: sub.currentPeriodEnd.toISOString() });
        break;
      case 'subscription.pending':
      case 'subscription.halted':
      case 'payment.failed':
        status = 'FAILED';
        failureReason =
          (typeof payEntity.error_description === 'string' && payEntity.error_description) ||
          (event === 'payment.failed' ? 'The payment failed' : 'Razorpay could not charge the subscription');
        if (isCurrent) await this.billing.setGatewayStatus(organizationId, 'PAST_DUE', 'billing.payment_failed', { reason: failureReason });
        break;
      default:
        break;
    }

    try {
      const tx = await this.transactions.create({
        organizationId,
        subscriptionId: sub.id,
        provider: 'razorpay',
        razorpayPaymentId: paymentId,
        razorpaySubscriptionId: checkout.razorpaySubscriptionId,
        eventId,
        eventType: event || 'unknown',
        planKey: checkout.planKey,
        billingCycle: checkout.billingCycle,
        amount,
        currency,
        status,
        paymentMethod: method,
        failureReason,
      });
      await this.audit.created(MODULE, 'PaymentTransaction', transactionView(tx), organizationId);
    } catch (err) {
      // The same event was delivered twice at once: the other delivery recorded it.
      if (!isUniqueViolation(err)) throw err;
      return { received: true, duplicate: true };
    }
    return { received: true };
  }

  // ── Internals ───────────────────────────────────────────────────────────

  /** Applies a paid period of the checkout's plan, allocates its credits and retires the subscription it replaces. */
  private async activate(checkout: PaymentTransaction, remote: RazorpaySubscription, payment: GatewayPayment | null): Promise<Subscription> {
    const organizationId = checkout.organizationId;
    const planKey = checkout.planKey ?? '';
    const cycle: BillingCycleName = checkout.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
    const before = await this.billing.ensureSubscription(organizationId);
    const periodStart = remote.currentStart ?? new Date();
    const periodEnd = remote.currentEnd ?? addMonths(periodStart, cycle === 'YEARLY' ? 12 : 1);
    const after = await this.billing.activateFromGateway(organizationId, {
      planKey,
      billingCycle: cycle,
      provider: 'razorpay',
      providerSubscriptionId: remote.id,
      providerCustomerId: remote.customerId,
      periodStart,
      periodEnd,
      payment,
    });
    // Credits are there when this returns (the subscription_updated event does the same, harmlessly).
    await this.credits.startPeriod(organizationId, planKey, after.currentPeriodStart, after.currentPeriodEnd);
    const replaced = before.provider === 'razorpay' ? before.providerSubscriptionId : null;
    if (replaced && replaced !== remote.id) {
      await this.razorpay.cancelSubscription(replaced, false).catch((err: unknown) => {
        this.logger.error(`Could not cancel the replaced Razorpay subscription ${replaced} of ${organizationId}: ${(err as Error).message}`);
      });
    }
    return after;
  }

  private log(checkout: PaymentTransaction, data: { eventType: string; status: string; razorpayPaymentId?: string; amount?: number; failureReason?: string }) {
    return this.transactions.create({
      organizationId: checkout.organizationId,
      subscriptionId: checkout.subscriptionId,
      provider: 'razorpay',
      razorpaySubscriptionId: checkout.razorpaySubscriptionId,
      planKey: checkout.planKey,
      billingCycle: checkout.billingCycle,
      currency: checkout.currency,
      ...data,
    });
  }
}
