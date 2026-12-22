import { BadRequestException, ConflictException, NotFoundException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { BillingProviderFactory } from '#app/services/billing/providers/billing-providers.js';
import { BillingRepository, type BillingAccount, type Subscription } from '#app/repositories/billing/billing.repository.js';
import { CouponsRepository, type Coupon } from '#app/repositories/billing/coupons.repository.js';
import { CouponsService, toCouponView } from './coupons.service.js';
import { InvoicesRepository } from '#app/repositories/billing/invoices.repository.js';
import { InvoicesService, formatMoney, toInvoiceView, type InvoiceLine } from './invoices.service.js';
import {
  allPlans,
  getPlan,
  isBillingCurrency,
  METRIC_LIMIT_FIELD,
  planPrice,
  TRIAL_PLAN_ID,
  trialPlan,
  type BillingCurrency,
  type BillingCycleName,
  type PlanDefinition,
} from '#app/constants/billing/plans.js';
import { USAGE_METRICS, UsageService, monthStart } from './usage.service.js';
import type { ChangePlanDto, UpdateBillingAccountDto } from '#app/dto/billing/billing.dto.js';
import { subscriptionAccess, trialDaysLeft } from './subscription-state.js';

const MODULE = 'billing';
const GB = 1024 ** 3;
const DAY = 86_400_000;

/** A verified gateway charge that starts (or renews) a paid period. */
export interface GatewayActivation {
  planKey: string;
  billingCycle: BillingCycleName;
  provider: string;
  providerSubscriptionId: string;
  providerCustomerId?: string | null;
  periodStart: Date;
  periodEnd: Date;
  /** The charge, when there is one: recorded as a paid invoice. Minor units. */
  payment?: { amount: number; currency: string; reference: string; methodLabel: string | null } | null;
}

const METRIC_META: Record<string, { label: string; unit: string }> = {
  seats: { label: 'Seats', unit: 'members' },
  storage: { label: 'Storage', unit: 'bytes' },
  ai_credits: { label: 'AI credits', unit: 'credits' },
  voice_minutes: { label: 'Voice minutes', unit: 'minutes' },
  whatsapp_messages: { label: 'WhatsApp messages', unit: 'messages' },
  api_calls: { label: 'API calls', unit: 'calls' },
};

/** Adds whole calendar months in UTC, clamping to the month's last day (Jan 31 + 1 month = Feb 28/29). */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}
const cycleMonths = (cycle: BillingCycleName) => (cycle === 'YEARLY' ? 12 : 1);
const fmtDay = (d: Date) => d.toISOString().slice(0, 10);

export interface PlanQuote {
  planId: string;
  planName: string;
  billingCycle: BillingCycleName;
  currency: BillingCurrency;
  direction: 'upgrade' | 'downgrade' | 'cycle_change' | 'new';
  price: number;
  credit: number;
  lineItems: InvoiceLine[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  coupon: ReturnType<typeof toCouponView> | null;
  periodStart: Date;
  periodEnd: Date;
  /** Plain-language proration explanation */
  note: string;
  /** Reasons the change cannot be made (e.g. too many members for the plan) */
  blockers: { code: string; message: string }[];
}

/**
 * Subscription lifecycle, plan catalog, proration, usage vs. limits and billing details. The manual
 * provider applies plan changes immediately and issues invoices settled offline; gateway providers
 * (Stripe, Razorpay) return a hosted checkout instead.
 */
export class BillingService {
  private readonly logger = new Logger('Billing');

  constructor(
    private readonly repo: BillingRepository,
    private readonly invoiceRepo: InvoicesRepository,
    private readonly couponRepo: CouponsRepository,
    private readonly usage: UsageService,
    private readonly providers: BillingProviderFactory,
    private readonly invoices: InvoicesService,
    private readonly coupons: CouponsService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
    private readonly config: AppConfigService,
  ) {}

  // ── Subscription ────────────────────────────────────────────────────────

  async overview(organizationId: string) {
    const sub = await this.ensureSubscription(organizationId);
    const currency = await this.currency(organizationId);
    const provider = this.providers.get();
    return {
      subscription: this.subscriptionView(sub, currency),
      provider: { name: provider.name, configured: provider.configured, hostedCheckout: provider.hostedCheckout },
      currency,
    };
  }

  async plans(organizationId: string) {
    const sub = await this.ensureSubscription(organizationId);
    const currency = await this.currency(organizationId);
    return {
      currency,
      currentPlanId: sub.planKey,
      currentCycle: sub.billingCycle,
      plans: allPlans()
        .filter((p) => p.active || p.id === sub.planKey)
        .map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          rank: p.rank,
          monthlyPrice: p.prices[currency].monthly,
          yearlyPrice: p.prices[currency].yearly,
          trialDays: p.trialDays,
          /** Priced per customer: contact sales instead of checking out */
          custom: p.custom,
          /** False for the trial and for custom plans */
          selectable: p.active && !p.custom && p.id !== TRIAL_PLAN_ID,
          limits: p.limits,
          features: p.features,
          recommended: !!p.recommended,
          current: p.id === sub.planKey,
        })),
    };
  }

  /** Price, proration credit, coupon discount and blockers for switching to `planId` / `cycle`. */
  async quote(organizationId: string, planId: string, cycle: BillingCycleName, couponCode?: string): Promise<PlanQuote & { coupon_: Coupon | null }> {
    const plan = requirePlan(planId);
    if (plan.id === TRIAL_PLAN_ID) {
      throw new BadRequestException({ message: 'The free trial starts once, when the organization is created. Choose a paid plan.', code: 'TRIAL_NOT_AVAILABLE' });
    }
    if (plan.custom) {
      throw new BadRequestException({ message: `${plan.name} is priced per customer. Contact sales to set it up.`, code: 'CONTACT_SALES' });
    }
    if (!plan.active) throw new BadRequestException({ message: `The ${plan.name} plan is no longer offered`, code: 'PLAN_NOT_AVAILABLE' });
    const sub = await this.ensureSubscription(organizationId);
    // An expired or canceled subscription can be bought again on the same plan.
    if (sub.planKey === plan.id && sub.billingCycle === cycle && subscriptionAccess(sub).usable && sub.status !== 'CANCELED') {
      throw new ConflictException({ message: `You are already on the ${plan.name} plan (${cycle.toLowerCase()})`, code: 'PLAN_UNCHANGED' });
    }
    const currency = await this.currency(organizationId);
    const current = getPlan(sub.planKey) ?? trialPlan();
    const now = new Date();
    const price = planPrice(plan, currency, cycle);
    const periodStart = now;
    const periodEnd = addMonths(now, cycleMonths(cycle));

    // Credit for the unused part of the current period, only if that period was actually paid.
    const unpaid = await this.currentPeriodUnpaidInvoice(organizationId, sub);
    const currentPrice = planPrice(current, currency, sub.billingCycle);
    const span = sub.currentPeriodEnd.getTime() - sub.currentPeriodStart.getTime();
    const remaining = span > 0 ? Math.min(1, Math.max(0, (sub.currentPeriodEnd.getTime() - now.getTime()) / span)) : 0;
    const paidPeriod = sub.status === 'ACTIVE' || sub.status === 'PAST_DUE';
    const credit = unpaid || currentPrice === 0 || !paidPeriod ? 0 : Math.min(Math.round(currentPrice * remaining), price);

    const lineItems: InvoiceLine[] = [];
    if (price > 0) {
      lineItems.push({
        description: `${plan.name} plan, ${cycle === 'YEARLY' ? 'yearly' : 'monthly'} (${fmtDay(periodStart)} – ${fmtDay(periodEnd)})`,
        quantity: 1,
        unitAmount: price,
        amount: price,
      });
    }
    if (credit > 0) {
      lineItems.push({ description: `Unused time on ${current.name} plan`, quantity: 1, unitAmount: -credit, amount: -credit });
    }
    const subtotal = Math.max(0, price - credit);

    let coupon: Coupon | null = null;
    if (couponCode) coupon = await this.coupons.check(couponCode, plan.id, currency);
    const discount = coupon ? this.coupons.discountFor(coupon, subtotal) : 0;
    const total = subtotal - discount;

    const blockers = await this.downgradeBlockers(organizationId, plan);
    const direction: PlanQuote['direction'] =
      plan.rank > current.rank ? 'upgrade' : plan.rank < current.rank ? 'downgrade' : 'cycle_change';
    const money = (n: number) => formatMoney(n, currency);
    const parts = [
      price > 0
        ? `${plan.name} (${cycle.toLowerCase()}) costs ${money(price)} and your new billing period runs ${fmtDay(periodStart)} to ${fmtDay(periodEnd)}.`
        : `The ${plan.name} plan is free; the switch takes effect immediately.`,
    ];
    if (credit > 0) parts.push(`You get a ${money(credit)} credit for the unused ${Math.round(remaining * 100)}% of your current ${current.name} period.`);
    if (unpaid && currentPrice > 0) parts.push(`Your unpaid invoice ${unpaid.number} for the current period is voided and replaced, so no credit applies.`);
    if (currentPrice > 0 && Math.round(currentPrice * remaining) > price && !unpaid) {
      parts.push('Your unused credit is larger than the new price; the difference is not refunded automatically. Contact support for a refund.');
    }
    if (discount > 0) parts.push(`Coupon ${coupon!.code} saves ${money(discount)}.`);
    parts.push(total > 0 ? `Due now: ${money(total)}.` : 'Nothing is due now.');

    return {
      planId: plan.id,
      planName: plan.name,
      billingCycle: cycle,
      currency,
      direction,
      price,
      credit,
      lineItems,
      subtotal,
      discount,
      tax: 0,
      total,
      coupon: coupon ? toCouponView(coupon) : null,
      coupon_: coupon,
      periodStart,
      periodEnd,
      note: parts.join(' '),
      blockers,
    };
  }

  async previewChange(organizationId: string, planId: string, cycle: BillingCycleName, couponCode?: string): Promise<PlanQuote> {
    const { coupon_: _c, ...quote } = await this.quote(organizationId, planId, cycle, couponCode);
    return quote;
  }

  /**
   * Manual provider: switches plan now, voids the replaced unpaid invoice, redeems the coupon and issues
   * a prorated invoice. Gateways: returns a hosted checkout; the plan changes once the payment settles.
   */
  async changePlan(organizationId: string, dto: ChangePlanDto, customerEmail: string | null) {
    const q = await this.quote(organizationId, dto.planId, dto.billingCycle, dto.couponCode);
    if (q.blockers.length) {
      throw new ConflictException({ message: q.blockers.map((b) => b.message).join(' '), code: q.blockers[0]!.code, details: { blockers: q.blockers } });
    }
    const provider = this.providers.get();
    if (provider.hostedCheckout && q.total > 0) {
      const base = this.config.frontendUrl;
      if (!isBillingCurrency(q.currency) || !Number.isSafeInteger(q.total) ||
          (provider.name === 'razorpay' && q.currency !== 'INR')) {
        throw new BadRequestException('Unsupported checkout currency or amount');
      }
      const checkout = await provider.createCheckoutSession({
        organizationId,
        planId: q.planId,
        planName: q.planName,
        cycle: q.billingCycle,
        currency: q.currency,
        amount: q.total,
        customerEmail: (await this.repo.findAccount(organizationId))?.billingEmail ?? customerEmail,
        couponCode: q.coupon?.code ?? null,
        successUrl: `${base}/dashboard/billing?checkout=success&provider=${provider.name}`,
        cancelUrl: `${base}/dashboard/billing?checkout=canceled`,
      });
      return { status: 'checkout_required' as const, checkout, quote: stripInternal(q), subscription: null, invoice: null };
    }

    return this.applyChange(organizationId, q, provider.name, null);
  }

  /**
   * Completes a hosted checkout after the gateway redirects back: the session is fetched from the
   * gateway with the secret key (never trusted from the browser), must belong to this organization and
   * be paid, and is applied once (repeat calls return the current state).
   */
  async confirmCheckout(organizationId: string, sessionId: string) {
    const provider = this.providers.get();
    if (!provider.hostedCheckout) {
      throw new BadRequestException({ message: 'This deployment bills manually; there is no checkout to confirm', code: 'CHECKOUT_NOT_AVAILABLE' });
    }
    const seen = await this.invoiceRepo.findPaymentByReference(organizationId, provider.name, sessionId);
    if (seen) {
      const sub = await this.ensureSubscription(organizationId);
      const invoice = seen.invoiceId ? await this.invoiceRepo.findById(seen.invoiceId) : null;
      return { status: 'already_applied' as const, subscription: this.subscriptionView(sub, await this.currency(organizationId)), invoice: invoice ? toInvoiceView(invoice) : null };
    }
    const c = await provider.retrieveCheckout(sessionId);
    if (c.organizationId !== organizationId) {
      throw new NotFoundException({ message: 'Checkout not found', code: 'CHECKOUT_NOT_FOUND' });
    }
    if (!c.paid) {
      throw new ConflictException({ message: 'The payment has not been completed yet', code: 'CHECKOUT_NOT_PAID' });
    }
    const plan = requirePlan(c.planId ?? '');
    const cycle: BillingCycleName = c.cycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY';
    const q = await this.quote(organizationId, plan.id, cycle);
    if (c.currency !== q.currency || !Number.isSafeInteger(c.amount) || c.amount <= 0 ||
        (c.expectedAmount != null && c.expectedAmount !== c.amount)) {
      throw new ConflictException('Payment does not match the checkout currency or amount');
    }
    const coupon = c.couponCode ? await this.couponRepo.findByCode(c.couponCode) : null;
    const result = await this.applyChange(organizationId, { ...q, coupon_: coupon }, provider.name, {
      amount: c.amount,
      reference: sessionId,
      methodLabel: c.methodLabel,
    });
    return { status: 'applied' as const, subscription: result.subscription, invoice: result.invoice };
  }

  /**
   * Switches the plan now: voids the replaced unpaid invoice, redeems the coupon and issues the prorated
   * invoice — open (settled offline) or, after a gateway checkout, paid with its payment recorded.
   */
  private async applyChange(
    organizationId: string,
    q: PlanQuote & { coupon_: Coupon | null },
    providerName: string,
    paid: { amount: number; reference: string; methodLabel: string | null } | null,
  ) {
    const before = await this.ensureSubscription(organizationId);
    const unpaid = await this.currentPeriodUnpaidInvoice(organizationId, before);
    if (unpaid) await this.invoices.void(organizationId, unpaid);
    if (q.coupon_) {
      // After a gateway charge the discount has already been granted; a cap reached meanwhile must not undo it.
      await this.coupons.redeem(q.coupon_).catch((err: unknown) => {
        if (!paid) throw err;
        this.logger.warn(`Coupon ${q.coupon_!.code} could not be counted after checkout: ${(err as Error).message}`);
      });
    }
    const plan = requirePlan(q.planId);
    const seats = plan.limits.seats ?? Math.max(1, await this.activeMembers(organizationId));
    const after = await this.repo.updateSubscriptionByOrganization(organizationId, {
      planKey: plan.id,
      billingCycle: q.billingCycle,
      seats,
      status: 'ACTIVE',
      currentPeriodStart: q.periodStart,
      currentPeriodEnd: q.periodEnd,
      cancelAtPeriodEnd: false,
      startedAt: before.startedAt ?? q.periodStart,
      couponCode: q.coupon_?.code ?? before.couponCode,
      provider: providerName,
      // A plan bought this way is not a gateway subscription (those renew through webhooks).
      providerSubscriptionId: null,
    });
    const subtotal = Math.max(0, q.lineItems.reduce((t, l) => t + l.amount, 0));
    const invoice = q.price > 0
      ? await this.invoices.issue(organizationId, {
          currency: q.currency,
          lineItems: q.lineItems,
          // A gateway charge is final: the invoice matches what was actually paid.
          discount: paid ? Math.max(0, subtotal - paid.amount) : q.discount,
          periodStart: q.periodStart,
          periodEnd: q.periodEnd,
          paid: !!paid,
        })
      : null;
    if (paid) await this.invoices.recordGatewayPayment(organizationId, invoice, providerName, paid);
    await this.audit.updated(MODULE, 'Subscription', subscriptionAudit(before), subscriptionAudit(after), organizationId);
    this.events.publish('billing.subscription_updated', organizationId, {
      planKey: plan.id,
      planName: plan.name,
      billingCycle: q.billingCycle,
      previousPlanKey: before.planKey,
      direction: q.direction,
      periodStart: q.periodStart.toISOString(),
      periodEnd: q.periodEnd.toISOString(),
    }, { target: { type: 'subscription', id: after.id } });
    return {
      status: 'applied' as const,
      checkout: null,
      quote: stripInternal(q),
      subscription: this.subscriptionView(after, q.currency),
      invoice: invoice ? toInvoiceView(invoice) : null,
    };
  }

  async cancel(organizationId: string) {
    const sub = await this.ensureSubscription(organizationId);
    if (sub.planKey === TRIAL_PLAN_ID) {
      throw new BadRequestException({ message: 'The free trial ends by itself; there is nothing to cancel', code: 'CANNOT_CANCEL_FREE_PLAN' });
    }
    if (sub.status === 'EXPIRED') {
      throw new ConflictException({ message: 'The subscription has already ended', code: 'SUBSCRIPTION_EXPIRED' });
    }
    if (sub.cancelAtPeriodEnd) {
      throw new ConflictException({ message: 'The subscription is already set to end with this period', code: 'ALREADY_CANCELED' });
    }
    const after = await this.repo.updateSubscriptionByOrganization(organizationId, { cancelAtPeriodEnd: true });
    await this.audit.updated(MODULE, 'Subscription', subscriptionAudit(sub), subscriptionAudit(after), organizationId);
    this.events.publish('billing.subscription_canceled', organizationId, { planKey: sub.planKey, endsAt: sub.currentPeriodEnd.toISOString() }, {
      target: { type: 'subscription', id: sub.id },
    });
    return this.subscriptionView(after, await this.currency(organizationId));
  }

  async resume(organizationId: string) {
    const sub = await this.ensureSubscription(organizationId);
    if (!sub.cancelAtPeriodEnd) {
      throw new ConflictException({ message: 'The subscription is not scheduled to cancel', code: 'NOT_CANCELED' });
    }
    const after = await this.repo.updateSubscriptionByOrganization(organizationId, { cancelAtPeriodEnd: false });
    await this.audit.updated(MODULE, 'Subscription', subscriptionAudit(sub), subscriptionAudit(after), organizationId);
    this.events.publish('billing.subscription_resumed', organizationId, { planKey: sub.planKey, planName: getPlan(sub.planKey)?.name }, {
      target: { type: 'subscription', id: sub.id },
    });
    return this.subscriptionView(after, await this.currency(organizationId));
  }

  /**
   * Applies a coupon to the subscription: it discounts the following renewal invoices while it stays
   * valid. (To use a coupon on a plan change, pass it to the change instead.)
   */
  async applyCoupon(organizationId: string, code: string) {
    const sub = await this.ensureSubscription(organizationId);
    if (sub.planKey === TRIAL_PLAN_ID) {
      throw new BadRequestException({ message: 'Coupons apply to paid plans. Choose a plan first.', code: 'COUPON_NOT_APPLICABLE' });
    }
    const currency = await this.currency(organizationId);
    const coupon = await this.coupons.check(code, sub.planKey, currency);
    if (sub.couponCode === coupon.code) {
      throw new ConflictException({ message: 'This coupon is already applied', code: 'COUPON_ALREADY_APPLIED' });
    }
    await this.coupons.redeem(coupon);
    const after = await this.repo.updateSubscriptionByOrganization(organizationId, { couponCode: coupon.code });
    await this.audit.updated(MODULE, 'Subscription', subscriptionAudit(sub), subscriptionAudit(after), organizationId);
    this.events.publish('billing.coupon_applied', organizationId, { code: coupon.code }, { target: { type: 'subscription', id: sub.id } });
    return { subscription: this.subscriptionView(after, currency), coupon: toCouponView(coupon) };
  }

  async validateCoupon(organizationId: string, code: string, planId?: string, cycle?: BillingCycleName) {
    const sub = await this.ensureSubscription(organizationId);
    const currency = await this.currency(organizationId);
    const targetPlan = requirePlan(planId ?? sub.planKey);
    const coupon = await this.coupons.check(code, targetPlan.id, currency);
    const price = planPrice(targetPlan, currency, cycle ?? sub.billingCycle);
    const discount = this.coupons.discountFor(coupon, price);
    return { valid: true, coupon: toCouponView(coupon), planId: targetPlan.id, currency, price, discount, total: price - discount };
  }

  // ── Usage ───────────────────────────────────────────────────────────────

  async usageSummary(organizationId: string) {
    const sub = await this.ensureSubscription(organizationId);
    const plan = getPlan(sub.planKey) ?? trialPlan();
    const now = new Date();
    const periodStart = monthStart(now);
    const periodEnd = new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1));
    const [metered, seats, storageBytes] = await Promise.all([
      this.usage.forPeriod(organizationId, now),
      this.activeMembers(organizationId),
      this.repo.storageBytes(organizationId),
    ]);
    const metric = (key: string, used: number, limit: number | null) => ({
      key,
      ...METRIC_META[key]!,
      used,
      limit,
      percent: limit === null ? null : limit === 0 ? (used > 0 ? 100 : 0) : Math.min(100, Math.round((used / limit) * 1000) / 10),
      exceeded: limit !== null && used > limit,
    });
    return {
      planId: plan.id,
      planName: plan.name,
      periodStart,
      periodEnd,
      metrics: [
        metric('seats', seats, plan.limits.seats),
        metric('storage', storageBytes, plan.limits.storageGb === null ? null : plan.limits.storageGb * GB),
        ...USAGE_METRICS.map((m) => metric(m, metered[m], plan.limits[METRIC_LIMIT_FIELD[m]])),
      ],
    };
  }

  // ── Billing details ─────────────────────────────────────────────────────

  async account(organizationId: string) {
    const row = await this.repo.findAccount(organizationId);
    return accountView(organizationId, row, await this.currency(organizationId));
  }

  async updateAccount(organizationId: string, dto: UpdateBillingAccountDto) {
    const before = await this.account(organizationId);
    const patch = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
    const row = await this.repo.upsertAccount(organizationId, { organizationId, currency: before.currency, ...patch }, patch);
    const after = accountView(organizationId, row, row.currency as BillingCurrency);
    await this.audit.updated(MODULE, 'BillingAccount', { id: organizationId, ...before }, { id: organizationId, ...after }, organizationId);
    this.events.publish('billing.account_updated', organizationId, {}, { target: { type: 'billing_account', id: organizationId } });
    return after;
  }

  // ── Internals ───────────────────────────────────────────────────────────

  /**
   * The organization's subscription. One created before trials existed starts its free trial on first
   * use. Periods that ended are rolled forward: a finished trial or a canceled plan becomes EXPIRED,
   * plans billed by invoice renew with an invoice, gateway subscriptions wait for the gateway's charge.
   */
  async ensureSubscription(organizationId: string): Promise<Subscription> {
    let sub = await this.repo.findSubscription(organizationId);
    if (!sub) {
      const now = new Date();
      const trial = trialPlan();
      const trialEndsAt = new Date(now.getTime() + Math.max(1, trial.trialDays) * DAY);
      try {
        sub = await this.repo.createSubscription({
          organizationId,
          planKey: trial.id,
          status: 'TRIALING',
          billingCycle: 'MONTHLY',
          seats: trial.limits.seats ?? 1,
          trialStartedAt: now,
          trialEndsAt,
          currentPeriodStart: now,
          currentPeriodEnd: trialEndsAt,
          provider: 'manual',
        });
      } catch (err) {
        // Two first requests raced: the other one created it.
        if (!isUniqueViolation(err)) throw err;
        sub = (await this.repo.findSubscription(organizationId))!;
      }
    }
    if (sub.currentPeriodEnd.getTime() <= Date.now()) sub = await this.rollover(sub);
    return this.refreshStatus(sub);
  }

  /** Marks the subscription EXPIRED (trial over, or a canceled plan reached its end). The plan stays, so the customer sees what they had. */
  private async expire(sub: Subscription, reason: 'trial_ended' | 'canceled'): Promise<Subscription> {
    const after = await this.repo.updateSubscription(sub.id, { status: 'EXPIRED', cancelAtPeriodEnd: false });
    await this.audit.updated(MODULE, 'Subscription', subscriptionAudit(sub), subscriptionAudit(after), sub.organizationId);
    this.events.publish(
      reason === 'trial_ended' ? 'billing.trial_expired' : 'billing.subscription_expired',
      sub.organizationId,
      { planKey: sub.planKey, planName: getPlan(sub.planKey)?.name ?? sub.planKey, reason, endedAt: sub.currentPeriodEnd.toISOString() },
      { target: { type: 'subscription', id: sub.id } },
    );
    return after;
  }

  /**
   * Publishes `billing.trial_expiring` for every trial that ends within a day, once per trial (the
   * activity log remembers that it was sent). The notification rules turn it into the owner's in-app
   * notification and email.
   */
  async remindExpiringTrials(limit = 500): Promise<number> {
    const now = new Date();
    const soon = await this.repo.findTrialsEndingBetween(now, new Date(now.getTime() + DAY), limit);
    let sent = 0;
    for (const sub of soon) {
      if (await this.repo.hasActivitySince(sub.organizationId, 'billing.trial_expiring', sub.trialStartedAt ?? sub.createdAt)) continue;
      this.events.publish(
        'billing.trial_expiring',
        sub.organizationId,
        { planKey: sub.planKey, planName: getPlan(sub.planKey)?.name ?? sub.planKey, endsAt: sub.trialEndsAt!.toISOString(), hoursLeft: Math.max(1, Math.round((sub.trialEndsAt!.getTime() - now.getTime()) / 3_600_000)) },
        { target: { type: 'subscription', id: sub.id } },
      );
      sent++;
    }
    return sent;
  }

  /** Expires every trial and canceled subscription whose end has passed (the scheduler calls this). */
  async expireDue(limit = 500): Promise<number> {
    const due = await this.repo.findDueForExpiry(new Date(), limit);
    let expired = 0;
    for (const { organizationId } of due) {
      try {
        if ((await this.ensureSubscription(organizationId)).status === 'EXPIRED') expired++;
      } catch (err) {
        this.logger.error(`Could not expire the subscription of ${organizationId}: ${(err as Error).message}`);
      }
    }
    return expired;
  }

  private async rollover(sub: Subscription): Promise<Subscription> {
    if (sub.status === 'EXPIRED' || sub.status === 'PAUSED') return sub;
    if (sub.status === 'TRIALING') return this.expire(sub, 'trial_ended');
    if (sub.status === 'CANCELED' || sub.cancelAtPeriodEnd) return this.expire(sub, 'canceled');
    // The gateway charges and tells us (webhook): the period moves when the charge arrives.
    if (isGatewaySubscription(sub)) return sub;
    const currency = await this.currency(sub.organizationId);
    let current = sub;
    for (let i = 0; i < 36 && current.currentPeriodEnd.getTime() <= Date.now(); i++) {
      const start = current.currentPeriodEnd;
      const end = addMonths(start, cycleMonths(current.billingCycle));
      current = await this.repo.updateSubscription(current.id, { currentPeriodStart: start, currentPeriodEnd: end });
      const plan = getPlan(current.planKey);
      const price = plan ? planPrice(plan, currency, current.billingCycle) : 0;
      if (plan && price > 0) {
        const coupon = await this.coupons.stillValid(current.couponCode, plan.id, currency);
        await this.invoices.issue(sub.organizationId, {
          currency,
          lineItems: [{
            description: `${plan.name} plan, ${current.billingCycle === 'YEARLY' ? 'yearly' : 'monthly'} renewal (${fmtDay(start)} – ${fmtDay(end)})`,
            quantity: 1,
            unitAmount: price,
            amount: price,
          }],
          discount: coupon ? this.coupons.discountFor(coupon, price) : 0,
          periodStart: start,
          periodEnd: end,
        });
      }
    }
    return current;
  }

  /** PAST_DUE while any invoice is overdue; ACTIVE again once settled. */
  private async refreshStatus(sub: Subscription): Promise<Subscription> {
    if (sub.status === 'CANCELED' || sub.status === 'TRIALING' || sub.status === 'EXPIRED' || sub.status === 'PAUSED') return sub;
    // For a gateway subscription the gateway's events decide the status.
    if (isGatewaySubscription(sub)) return sub;
    const overdue = await this.invoiceRepo.countOverdue(sub.organizationId, new Date());
    const status = overdue > 0 ? 'PAST_DUE' : 'ACTIVE';
    if (status === sub.status) return sub;
    return this.repo.updateSubscription(sub.id, { status });
  }

  private async currentPeriodUnpaidInvoice(organizationId: string, sub: Subscription) {
    return this.invoiceRepo.findOpenSince(organizationId, sub.currentPeriodStart);
  }

  private async downgradeBlockers(organizationId: string, plan: PlanDefinition) {
    const blockers: { code: string; message: string }[] = [];
    const members = await this.activeMembers(organizationId);
    if (plan.limits.seats !== null && members > plan.limits.seats) {
      blockers.push({
        code: 'SEAT_LIMIT_EXCEEDED',
        message: `${plan.name} allows ${plan.limits.seats} members and you have ${members}. Deactivate ${members - plan.limits.seats} first.`,
      });
    }
    if (plan.limits.storageGb !== null) {
      const used = await this.repo.storageBytes(organizationId);
      if (used > plan.limits.storageGb * GB) {
        blockers.push({
          code: 'STORAGE_LIMIT_EXCEEDED',
          message: `${plan.name} includes ${plan.limits.storageGb} GB of storage and you use ${(used / GB).toFixed(1)} GB. Delete files first.`,
        });
      }
    }
    return blockers;
  }

  private activeMembers(organizationId: string) {
    return this.repo.countActiveMembers(organizationId);
  }

  /** Invoice currency: the billing account's, else INR for Indian-currency organizations, else USD. */
  async currency(organizationId: string): Promise<BillingCurrency> {
    const account = await this.repo.findAccountCurrency(organizationId);
    if (account && isBillingCurrency(account.currency)) return account.currency;
    const org = await this.repo.organizationCurrency(organizationId);
    return org?.currency === 'INR' ? 'INR' : 'USD';
  }

  subscriptionView(sub: Subscription, currency: BillingCurrency) {
    const plan = getPlan(sub.planKey) ?? trialPlan();
    const price = planPrice(plan, currency, sub.billingCycle);
    const access = subscriptionAccess(sub);
    const trial = plan.id === TRIAL_PLAN_ID;
    const renews = !trial && !sub.cancelAtPeriodEnd && (sub.status === 'ACTIVE' || sub.status === 'PAST_DUE');
    return {
      id: sub.id,
      planId: plan.id,
      planName: plan.name,
      status: sub.status,
      /** TRIAL | ACTIVE | EXPIRED | CANCELLED | PAUSED | PAYMENT_FAILED */
      state: access.state,
      /** False when premium features are switched off; `restriction` says why */
      usable: access.usable,
      restriction: access.usable ? null : { code: access.code!, message: access.message! },
      billingCycle: sub.billingCycle,
      seats: sub.seats,
      price,
      currency,
      currentPeriodStart: sub.currentPeriodStart,
      currentPeriodEnd: sub.currentPeriodEnd,
      renewsAt: renews ? sub.currentPeriodEnd : null,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      trialEndsAt: sub.trialEndsAt ?? null,
      trialStartDate: sub.trialStartedAt ?? null,
      trialEndDate: sub.trialEndsAt ?? null,
      trialDaysRemaining: trialDaysLeft(sub),
      subscriptionStartDate: sub.startedAt ?? null,
      subscriptionEndDate: trial ? null : sub.currentPeriodEnd,
      nextBillingDate: renews ? sub.currentPeriodEnd : null,
      autoRenew: renews,
      razorpaySubscriptionId: sub.provider === 'razorpay' ? sub.providerSubscriptionId ?? null : null,
      couponCode: sub.couponCode ?? null,
      provider: sub.provider,
      limits: plan.limits,
      capabilities: plan.capabilities,
    };
  }

  // ── Gateway subscriptions (Razorpay) ───────────────────────────────────────

  findByGatewaySubscription(provider: string, providerSubscriptionId: string): Promise<Subscription | null> {
    return this.repo.findByProviderSubscription(provider, providerSubscriptionId);
  }

  /**
   * A verified gateway charge began a paid period: the plan becomes ACTIVE for exactly that period, the
   * charge is recorded as a paid invoice, and the credits of the plan are allocated (through the
   * subscription_updated event). Applying the same period or the same payment again changes nothing.
   */
  async activateFromGateway(organizationId: string, a: GatewayActivation): Promise<Subscription> {
    const plan = requirePlan(a.planKey);
    const before = await this.ensureSubscription(organizationId);
    const samePeriod =
      before.providerSubscriptionId === a.providerSubscriptionId &&
      before.planKey === plan.id &&
      before.status === 'ACTIVE' &&
      before.currentPeriodEnd.getTime() >= a.periodEnd.getTime();
    let after = before;
    if (!samePeriod) {
      const unpaid = await this.currentPeriodUnpaidInvoice(organizationId, before);
      if (unpaid) await this.invoices.void(organizationId, unpaid);
      after = await this.repo.updateSubscription(before.id, {
        planKey: plan.id,
        billingCycle: a.billingCycle,
        seats: plan.limits.seats ?? Math.max(1, await this.activeMembers(organizationId)),
        status: 'ACTIVE',
        currentPeriodStart: a.periodStart,
        currentPeriodEnd: a.periodEnd,
        cancelAtPeriodEnd: false,
        startedAt: before.startedAt ?? a.periodStart,
        provider: a.provider,
        providerSubscriptionId: a.providerSubscriptionId,
        ...(a.providerCustomerId ? { providerCustomerId: a.providerCustomerId } : {}),
      });
      await this.audit.updated(MODULE, 'Subscription', subscriptionAudit(before), subscriptionAudit(after), organizationId);
      this.events.publish('billing.subscription_updated', organizationId, {
        planKey: plan.id,
        planName: plan.name,
        billingCycle: a.billingCycle,
        previousPlanKey: before.planKey,
        direction: before.planKey === plan.id ? 'renewal' : plan.rank >= (getPlan(before.planKey)?.rank ?? 0) ? 'upgrade' : 'downgrade',
        periodStart: a.periodStart.toISOString(),
        periodEnd: a.periodEnd.toISOString(),
      }, { target: { type: 'subscription', id: after.id } });
      if (before.planKey === plan.id && before.providerSubscriptionId === a.providerSubscriptionId && before.status !== 'TRIALING') {
        this.events.publish('billing.subscription_renewed', organizationId, { planKey: plan.id, planName: plan.name, nextBillingDate: a.periodEnd.toISOString() }, {
          target: { type: 'subscription', id: after.id },
        });
      }
    }
    const p = a.payment;
    if (p && p.amount > 0 && !(await this.invoiceRepo.findPaymentByReference(organizationId, a.provider, p.reference))) {
      const currency: BillingCurrency = isBillingCurrency(p.currency) ? p.currency : 'INR';
      const invoice = await this.invoices.issue(organizationId, {
        currency,
        lineItems: [{
          description: `${plan.name} plan, ${a.billingCycle === 'YEARLY' ? 'yearly' : 'monthly'} (${fmtDay(a.periodStart)} – ${fmtDay(a.periodEnd)})`,
          quantity: 1,
          unitAmount: p.amount,
          amount: p.amount,
        }],
        discount: 0,
        periodStart: a.periodStart,
        periodEnd: a.periodEnd,
        paid: true,
      });
      await this.invoices.recordGatewayPayment(organizationId, invoice, a.provider, { amount: p.amount, reference: p.reference, methodLabel: p.methodLabel });
    }
    return after;
  }

  /** The gateway reported a state change (payment failed, paused, resumed, canceled). */
  async setGatewayStatus(
    organizationId: string,
    status: 'ACTIVE' | 'PAST_DUE' | 'PAUSED' | 'CANCELED',
    event: 'billing.payment_failed' | 'billing.subscription_paused' | 'billing.subscription_resumed' | 'billing.subscription_canceled',
    data: Record<string, unknown> = {},
  ): Promise<Subscription> {
    const before = await this.ensureSubscription(organizationId);
    if (before.status === status || before.status === 'EXPIRED') return before;
    let after = await this.repo.updateSubscription(before.id, { status, ...(status === 'CANCELED' ? { cancelAtPeriodEnd: false } : {}) });
    await this.audit.updated(MODULE, 'Subscription', subscriptionAudit(before), subscriptionAudit(after), organizationId);
    this.events.publish(event, organizationId, { planKey: before.planKey, planName: getPlan(before.planKey)?.name ?? before.planKey, ...data }, {
      target: { type: 'subscription', id: before.id },
    });
    if (status === 'CANCELED' && after.currentPeriodEnd.getTime() <= Date.now()) after = await this.rollover(after);
    return after;
  }
}

const isGatewaySubscription = (sub: Subscription) => sub.provider === 'razorpay' && !!sub.providerSubscriptionId;

function requirePlan(id: string): PlanDefinition {
  const plan = getPlan(id);
  if (!plan) throw new BadRequestException({ message: `Unknown plan "${id}"`, code: 'PLAN_NOT_FOUND' });
  return plan;
}

function stripInternal<T extends { coupon_: unknown }>(q: T): Omit<T, 'coupon_'> {
  const { coupon_: _c, ...rest } = q;
  return rest;
}

const subscriptionAudit = (s: Subscription) => ({
  id: s.id,
  planKey: s.planKey,
  status: s.status,
  billingCycle: s.billingCycle,
  seats: s.seats,
  cancelAtPeriodEnd: s.cancelAtPeriodEnd,
  couponCode: s.couponCode,
  currentPeriodEnd: s.currentPeriodEnd,
});

function accountView(organizationId: string, row: BillingAccount | null, currency: BillingCurrency) {
  return {
    organizationId,
    billingEmail: row?.billingEmail ?? null,
    companyName: row?.companyName ?? null,
    taxId: row?.taxId ?? null,
    addressLine1: row?.addressLine1 ?? null,
    addressLine2: row?.addressLine2 ?? null,
    city: row?.city ?? null,
    region: row?.region ?? null,
    postalCode: row?.postalCode ?? null,
    country: row?.country ?? null,
    currency,
    updatedAt: row?.updatedAt ?? null,
  };
}
