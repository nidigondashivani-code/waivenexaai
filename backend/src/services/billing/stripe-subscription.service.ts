import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import { TRIAL_PLAN_ID, type BillingCycleName } from '#app/constants/billing/plans.js';
import type { AppConfigService } from '#app/config/app-config.service.js';
import type { AuditService } from '#app/services/audit/audit.service.js';
import type { PaymentTransactionsRepository } from '#app/repositories/billing/payment-transactions.repository.js';
import { addMonths, type BillingService } from './billing.service.js';
import type { CreditService } from './credit.service.js';
import type { StripeGateway } from './providers/stripe-gateway.js';
import type { SubscriptionActor } from './subscription.service.js';

const MODULE = 'billing';
const record = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/**
 * Stripe Subscription Checkout (`mode: "subscription"`) and webhook handler.
 * Handles `POST /api/subscription/create-checkout`, `POST /api/subscription/confirm-checkout`,
 * and `POST /api/webhooks/stripe`.
 */
export class StripeSubscriptionService {
  private readonly logger = new Logger('StripeSubscription');

  constructor(
    private readonly billing: BillingService,
    private readonly credits: CreditService,
    private readonly stripe: StripeGateway,
    private readonly transactions: PaymentTransactionsRepository,
    private readonly audit: AuditService,
    private readonly config: AppConfigService,
  ) {}

  async createCheckout(
    organizationId: string,
    actor: SubscriptionActor,
    input: { planId: string; billingCycle?: BillingCycleName },
  ) {
    const cycle: BillingCycleName = input.billingCycle ?? 'MONTHLY';
    const row = await this.credits.planRowByIdOrKey(input.planId);
    if (!row || !row.active) {
      throw new NotFoundException({ message: 'Subscription plan not found', code: 'PLAN_NOT_FOUND' });
    }
    if (row.key === TRIAL_PLAN_ID) {
      throw new BadRequestException({
        message: 'Free Trial does not require Stripe checkout.',
        code: 'TRIAL_NO_CHECKOUT',
      });
    }
    if (row.customPricing) {
      throw new ConflictException({
        message: 'Enterprise pricing is custom. Please contact sales.',
        code: 'PLAN_CUSTOM_PRICING',
      });
    }

    const sub = await this.billing.ensureSubscription(organizationId);
    const amount = cycle === 'YEARLY' ? (row.yearlyPrice ?? row.price * 10) : row.price;
    const priceId = await this.resolveStripePriceId(row.key, row.name, row.currency, cycle, amount, row.stripePriceId, row.stripeYearlyPriceId);

    const baseUrl = this.config.frontendUrl;
    const session = await this.stripe.createSubscriptionCheckout({
      priceId,
      customerEmail: actor.email,
      organizationId,
      planId: row.id,
      planKey: row.key,
      userId: actor.userId,
      billingCycle: cycle,
      successUrl: `${baseUrl}/subscription/success?session_id={CHECKOUT_SESSION_ID}`,
      cancelUrl: `${baseUrl}/subscription/cancel`,
    });

    await this.transactions.create({
      organizationId,
      subscriptionId: sub.id,
      provider: 'stripe',
      razorpaySubscriptionId: session.id,
      eventType: 'stripe.checkout.created',
      planKey: row.key,
      billingCycle: cycle,
      amount,
      currency: row.currency,
      status: 'CREATED',
      metadata: { requestedById: actor.userId, stripePriceId: priceId, stripeSessionId: session.id },
    });

    return {
      success: true,
      checkoutUrl: session.url,
      sessionId: session.id,
    };
  }

  /** Called by `/subscription/success?session_id=...` to verify payment with Stripe and activate immediately. */
  async confirmCheckout(organizationId: string, sessionId: string) {
    const session = await this.stripe.retrieveCheckoutSession(sessionId);
    const metaOrgId = session.metadata.organizationId;
    if (metaOrgId && metaOrgId !== organizationId) {
      throw new NotFoundException({ message: 'Checkout session not found for this organization', code: 'CHECKOUT_NOT_FOUND' });
    }
    if (session.paymentStatus !== 'paid' && session.status !== 'complete') {
      const sub = await this.billing.ensureSubscription(organizationId);
      const currency = await this.billing.currency(organizationId);
      return { status: 'pending' as const, subscription: this.billing.subscriptionView(sub, currency) };
    }
    const planKey = session.metadata.planKey;
    const cycle: BillingCycleName = session.metadata.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
    if (!planKey) {
      throw new BadRequestException({ message: 'Checkout session is missing plan metadata', code: 'INVALID_CHECKOUT_SESSION' });
    }

    const remoteSub = session.subscriptionId ? await this.stripe.retrieveSubscription(session.subscriptionId) : null;
    const periodStart = remoteSub?.currentPeriodStart ?? new Date();
    const periodEnd = remoteSub?.currentPeriodEnd ?? addMonths(periodStart, cycle === 'YEARLY' ? 12 : 1);

    const existing = await this.transactions.findStripeCheckout(organizationId, session.id);
    const alreadyPaid = existing?.status === 'CAPTURED';
    const after = await this.billing.activateFromGateway(organizationId, {
      planKey,
      billingCycle: cycle,
      provider: 'stripe',
      providerSubscriptionId: session.subscriptionId ?? session.id,
      providerCustomerId: session.customerId,
      periodStart,
      periodEnd,
      payment: alreadyPaid
        ? null
        : {
            amount: session.amountTotal,
            currency: session.currency,
            reference: session.id,
            methodLabel: 'Stripe',
          },
    });
    await this.settleCheckout(organizationId, session.id, {
      subscriptionId: after.id,
      planKey,
      cycle,
      amount: session.amountTotal,
      currency: session.currency,
      paymentIntentId: session.paymentIntentId,
      customerId: session.customerId,
      stripeSubscriptionId: session.subscriptionId,
      eventType: 'stripe.checkout.confirmed',
    });
    await this.credits.startPeriod(organizationId, planKey, after.currentPeriodStart, after.currentPeriodEnd);
    const wallet = await this.credits.wallet(organizationId);
    const currency = await this.billing.currency(organizationId);
    return {
      status: 'active' as const,
      subscription: this.billing.subscriptionView(after, currency),
      credits: {
        totalCredits: wallet.allocatedCredits + wallet.purchasedCredits,
        remainingCredits: wallet.remainingCredits,
      },
    };
  }

  /**
   * Reconciles any pending Stripe Checkout rows for an organization by checking Stripe directly.
   * Ensures already-paid checkouts activate even if the webhook or success redirect was missed.
   */
  async reconcilePendingCheckouts(organizationId: string): Promise<void> {
    if (!this.stripe.configured) return;
    const pending = await this.transactions.findOpenStripeCheckouts(organizationId);
    for (const row of pending) {
      if (!row.razorpaySubscriptionId) continue;
      try {
        await this.confirmCheckout(organizationId, row.razorpaySubscriptionId);
      } catch (err) {
        this.logger.warn(`Failed to reconcile Stripe checkout ${row.razorpaySubscriptionId}: ${(err as Error).message}`);
      }
    }
  }

  /**
   * Marks the Checkout row this server opened as paid (PENDING → SUCCESS in the admin views) and stores
   * the Stripe ids. Creates the row if it is missing. Safe to repeat: a settled row is only completed.
   */
  private async settleCheckout(
    organizationId: string,
    sessionId: string,
    d: {
      subscriptionId: string;
      planKey: string;
      cycle: BillingCycleName;
      amount: number;
      currency: string;
      paymentIntentId: string | null;
      customerId: string | null;
      stripeSubscriptionId: string | null;
      eventType: string;
      eventId?: string | null;
    },
  ) {
    const ids = { stripePaymentIntentId: d.paymentIntentId, stripeCustomerId: d.customerId, stripeSubscriptionId: d.stripeSubscriptionId, stripeSessionId: sessionId };
    const row = await this.transactions.findStripeCheckout(organizationId, sessionId);
    try {
      if (row) {
        await this.transactions.update(row.id, {
          status: 'CAPTURED',
          razorpayPaymentId: d.paymentIntentId ?? row.razorpayPaymentId ?? sessionId,
          amount: d.amount || row.amount,
          currency: d.currency || row.currency,
          failureReason: null,
          metadata: { ...record(row.metadata), ...ids, settledBy: d.eventType },
          ...(d.eventId && !row.eventId ? { eventId: d.eventId } : {}),
        });
        if (row.status !== 'CAPTURED') {
          await this.audit.updated(MODULE, 'PaymentTransaction', { id: row.id, status: row.status }, { id: row.id, status: 'CAPTURED', event: d.eventType }, organizationId);
        }
        return;
      }
      const tx = await this.transactions.create({
        organizationId,
        subscriptionId: d.subscriptionId,
        provider: 'stripe',
        razorpayPaymentId: d.paymentIntentId ?? sessionId,
        razorpaySubscriptionId: sessionId,
        eventId: d.eventId ?? null,
        eventType: d.eventType,
        planKey: d.planKey,
        billingCycle: d.cycle,
        amount: d.amount,
        currency: d.currency,
        status: 'CAPTURED',
        paymentMethod: 'stripe',
        metadata: ids,
      });
      await this.audit.created(MODULE, 'PaymentTransaction', { id: tx.id, event: tx.eventType, status: tx.status, amount: tx.amount }, organizationId);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err; // the same event was recorded concurrently
    }
  }

  /** Handles Stripe webhook events with signature verification and idempotency. */
  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    if (!this.stripe.webhookConfigured) {
      throw new ServiceUnavailableException({ message: 'STRIPE_WEBHOOK_SECRET is not configured', code: 'WEBHOOK_NOT_CONFIGURED' });
    }
    if (!rawBody || !this.stripe.verifyWebhookSignature(rawBody, signature)) {
      this.logger.warn('Rejected a Stripe webhook with a missing or invalid signature');
      throw new UnauthorizedException({ message: 'Invalid Stripe webhook signature', code: 'INVALID_WEBHOOK_SIGNATURE' });
    }
    let body: Record<string, unknown>;
    try {
      body = record(JSON.parse(rawBody.toString('utf8')));
    } catch {
      throw new BadRequestException({ message: 'The webhook body is not JSON', code: 'INVALID_WEBHOOK_BODY' });
    }

    await this.credits.ensurePlans();
    const eventId = typeof body.id === 'string' ? body.id.slice(0, 120) : '';
    const eventType = typeof body.type === 'string' ? body.type : '';
    if (eventId && (await this.transactions.findByEventId(eventId))) {
      return { received: true, duplicate: true };
    }

    const obj = record(record(body.data).object);
    const parentSub = record(record(obj.parent).subscription_details);
    const firstLine = record(((obj.lines as { data?: unknown[] } | undefined)?.data ?? [])[0]);
    const str = (v: unknown) => (typeof v === 'string' && v ? v : null);
    const isSubscriptionEvent = eventType.startsWith('customer.subscription.');
    // Invoices name their subscription at `subscription` (older API) or `parent.subscription_details` (newer).
    const stripeSubIdFromEvent = isSubscriptionEvent
      ? str(obj.id)
      : str(obj.subscription) ?? str(parentSub.subscription) ?? str(record(record(firstLine.parent).subscription_item_details).subscription);
    const meta = {
      ...record(record(obj.subscription_details).metadata),
      ...record(parentSub.metadata),
      ...record(obj.metadata),
    };
    let organizationId = typeof meta.organizationId === 'string' ? meta.organizationId : null;
    if (!organizationId && stripeSubIdFromEvent) {
      organizationId = (await this.billing.findByGatewaySubscription('stripe', stripeSubIdFromEvent))?.organizationId ?? null;
    }
    if (!organizationId) {
      this.logger.warn(`Ignored Stripe event ${eventType}: cannot tell which organization it belongs to`);
      return { received: true, ignored: true };
    }

    const sub = await this.billing.ensureSubscription(organizationId);
    const planKey = typeof meta.planKey === 'string' ? meta.planKey : sub.planKey;
    const cycle: BillingCycleName = meta.billingCycle === 'YEARLY' ? 'YEARLY' : meta.billingCycle === 'MONTHLY' ? 'MONTHLY' : sub.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
    const customerId = str(obj.customer);
    const stripeSubId = stripeSubIdFromEvent ?? sub.providerSubscriptionId;

    /** The billing period: the event's own when it carries one, otherwise what Stripe says now. */
    const periodOf = async (start: unknown, end: unknown) => {
      if (typeof start === 'number' && typeof end === 'number' && end > start) return { periodStart: new Date(start * 1000), periodEnd: new Date(end * 1000) };
      const remote = stripeSubId ? await this.stripe.retrieveSubscription(stripeSubId).catch(() => null) : null;
      const periodStart = remote?.currentPeriodStart ?? new Date();
      return { periodStart, periodEnd: remote?.currentPeriodEnd ?? addMonths(periodStart, cycle === 'YEARLY' ? 12 : 1) };
    };
    const activate = async (period: { periodStart: Date; periodEnd: Date }, payment: { amount: number; currency: string; reference: string } | null) => {
      const after = await this.billing.activateFromGateway(organizationId!, {
        planKey,
        billingCycle: cycle,
        provider: 'stripe',
        providerSubscriptionId: stripeSubId ?? '',
        providerCustomerId: customerId,
        ...period,
        payment: payment ? { ...payment, methodLabel: 'Stripe' } : null,
      });
      await this.credits.startPeriod(organizationId!, planKey, after.currentPeriodStart, after.currentPeriodEnd);
      return after;
    };

    let txStatus = 'RECEIVED';
    let amount = 0;
    let currency = 'INR';
    let failureReason: string | null = null;
    let settled = false;

    switch (eventType) {
      case 'checkout.session.completed': {
        const paid = obj.payment_status === 'paid' || obj.payment_status === 'no_payment_required';
        txStatus = paid ? 'CAPTURED' : 'COMPLETED';
        amount = typeof obj.amount_total === 'number' ? obj.amount_total : 0;
        currency = typeof obj.currency === 'string' ? obj.currency.toUpperCase() : 'INR';
        if (paid) {
          const sessionId = String(obj.id ?? '');
          const after = await activate(await periodOf(undefined, undefined), {
            amount,
            currency,
            reference: sessionId || eventId,
          });
          await this.settleCheckout(organizationId, sessionId, {
            subscriptionId: after.id,
            planKey,
            cycle,
            amount,
            currency,
            paymentIntentId: str(obj.payment_intent),
            customerId,
            stripeSubscriptionId: stripeSubId,
            eventType,
            eventId: eventId || null,
          });
          settled = true;
        }
        break;
      }
      case 'checkout.session.expired': {
        txStatus = 'CANCELLED';
        const row = await this.transactions.findStripeCheckout(organizationId, String(obj.id ?? ''));
        if (row && row.status === 'CREATED') await this.transactions.update(row.id, { status: 'CANCELLED', failureReason: 'Checkout expired' });
        break;
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const status = String(obj.status ?? '');
        txStatus = status.toUpperCase() || 'UPDATED';
        if (status === 'active') {
          const item = record(((obj.items as { data?: unknown[] } | undefined)?.data ?? [])[0]);
          await activate(await periodOf(obj.current_period_start ?? item.current_period_start, obj.current_period_end ?? item.current_period_end), null);
        } else if (status === 'past_due' || status === 'unpaid') {
          await this.billing.setGatewayStatus(organizationId, 'PAST_DUE', 'billing.payment_failed');
        } else if (status === 'paused') {
          await this.billing.setGatewayStatus(organizationId, 'PAUSED', 'billing.subscription_paused');
        } else if (status === 'canceled') {
          await this.billing.setGatewayStatus(organizationId, 'CANCELED', 'billing.subscription_canceled');
        }
        break;
      }
      case 'customer.subscription.deleted':
        txStatus = 'CANCELLED';
        await this.billing.setGatewayStatus(organizationId, 'CANCELED', 'billing.subscription_canceled');
        break;
      case 'invoice.paid':
      case 'invoice.payment_succeeded': {
        txStatus = 'CAPTURED';
        amount = typeof obj.amount_paid === 'number' ? obj.amount_paid : 0;
        currency = typeof obj.currency === 'string' ? obj.currency.toUpperCase() : 'INR';
        const linePeriod = record(firstLine.period);
        // The first invoice of a subscription is recorded by checkout.session.completed; renewals are recorded here.
        const firstInvoice = obj.billing_reason === 'subscription_create';
        const after = await activate(
          await periodOf(linePeriod.start, linePeriod.end),
          firstInvoice ? null : { amount, currency, reference: String(obj.id ?? eventId) },
        );
        // If invoice.paid arrives before checkout.session.completed (or without it), settle any pending checkout row.
        if (firstInvoice) {
          const openCheckout = await this.transactions.openCheckout(organizationId, new Date(Date.now() - 24 * 60 * 60_000));
          if (openCheckout && openCheckout.provider === 'stripe' && openCheckout.razorpaySubscriptionId) {
            await this.settleCheckout(organizationId, openCheckout.razorpaySubscriptionId, {
              subscriptionId: after.id,
              planKey,
              cycle,
              amount,
              currency,
              paymentIntentId: str(obj.payment_intent),
              customerId,
              stripeSubscriptionId: stripeSubId,
              eventType,
              eventId: eventId || null,
            });
            settled = true;
          }
        }
        break;
      }
      case 'invoice.payment_failed':
        txStatus = 'FAILED';
        amount = typeof obj.amount_due === 'number' ? obj.amount_due : 0;
        currency = typeof obj.currency === 'string' ? obj.currency.toUpperCase() : 'INR';
        failureReason = 'Stripe invoice payment failed';
        await this.billing.setGatewayStatus(organizationId, 'PAST_DUE', 'billing.payment_failed', { reason: failureReason });
        break;
      default:
        break;
    }

    // The settled Checkout row already carries this event; every other event is recorded as its own row.
    if (settled) return { received: true };
    try {
      const tx = await this.transactions.create({
        organizationId,
        subscriptionId: sub.id,
        provider: 'stripe',
        razorpayPaymentId: str(obj.payment_intent) ?? str(obj.id),
        razorpaySubscriptionId: stripeSubId,
        eventId: eventId || null,
        eventType: eventType || 'unknown',
        planKey,
        billingCycle: cycle,
        amount,
        currency,
        status: txStatus,
        paymentMethod: 'stripe',
        failureReason,
      });
      await this.audit.created(MODULE, 'PaymentTransaction', { id: tx.id, event: tx.eventType, status: tx.status, amount: tx.amount }, organizationId);
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
      return { received: true, duplicate: true };
    }

    return { received: true };
  }

  private async resolveStripePriceId(
    planKey: string,
    planName: string,
    currency: string,
    cycle: BillingCycleName,
    amount: number,
    monthlyPriceId: string | null,
    yearlyPriceId: string | null,
  ): Promise<string> {
    const existing = cycle === 'YEARLY' ? yearlyPriceId : monthlyPriceId;
    if (existing) return existing;
    if (amount <= 0) {
      throw new BadRequestException({ message: `${planName} has no price to charge`, code: 'PLAN_NOT_PURCHASABLE' });
    }
    const created = await this.stripe.createPrice({
      name: planName,
      amount,
      currency,
      interval: cycle === 'YEARLY' ? 'year' : 'month',
      planKey,
    });
    await this.credits.saveStripePriceId(planKey, cycle, created);
    return created;
  }
}
