import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadGatewayException, ServiceUnavailableException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { pickText } from '#app/utils/json-path.js';
import type { AppConfigService } from '#app/config/app-config.service.js';

const API = 'https://api.stripe.com/v1';

export interface StripeCheckoutSessionResult {
  id: string;
  url: string;
  paymentStatus: string;
  status: string;
  customerId: string | null;
  subscriptionId: string | null;
  paymentIntentId: string | null;
  amountTotal: number;
  currency: string;
  metadata: Record<string, string>;
}

export interface StripeSubscriptionInfo {
  id: string;
  status: string;
  customerId: string | null;
  currentPeriodStart: Date;
  currentPeriodEnd: Date;
  metadata: Record<string, string>;
}

const unix = (v: unknown, fallback: Date): Date => (typeof v === 'number' && v > 0 ? new Date(v * 1000) : fallback);

function toStringRecord(v: unknown): Record<string, string> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
  return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, val]) => [k, String(val)]));
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Stripe Subscriptions & Checkout (`mode: "subscription"`).
 * `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` stay strictly on the server;
 * only `STRIPE_PUBLIC_KEY` (if needed) is safe for clients.
 */
export class StripeGateway {
  private readonly logger = new Logger('Stripe');

  constructor(private readonly config: AppConfigService) {}

  private get secretKey(): string | undefined {
    return this.config.optional('STRIPE_SECRET_KEY');
  }

  get publicKey(): string | undefined {
    return this.config.optional('STRIPE_PUBLIC_KEY');
  }

  get configured(): boolean {
    return !!this.secretKey;
  }

  get webhookConfigured(): boolean {
    return !!this.config.optional('STRIPE_WEBHOOK_SECRET');
  }

  /** Creates a recurring Stripe Price (and inline Product) for a plan when `stripePriceId` is not yet stored. */
  async createPrice(input: {
    name: string;
    amount: number;
    currency: string;
    interval: 'month' | 'year';
    planKey: string;
  }): Promise<string> {
    const form = new URLSearchParams({
      unit_amount: String(input.amount),
      currency: input.currency.toLowerCase(),
      'recurring[interval]': input.interval,
      'product_data[name]': `GAVOX AI ${input.name}`,
      'metadata[planKey]': input.planKey,
    });
    const res = await this.call('POST', '/prices', form);
    return String(res.id);
  }

  /** Creates a Stripe Checkout Session in `subscription` mode. */
  async createSubscriptionCheckout(input: {
    priceId: string;
    customerEmail: string | null;
    organizationId: string;
    planId: string;
    planKey: string;
    userId: string;
    billingCycle: 'MONTHLY' | 'YEARLY';
    successUrl: string;
    cancelUrl: string;
  }): Promise<StripeCheckoutSessionResult> {
    const form = new URLSearchParams({
      mode: 'subscription',
      'line_items[0][price]': input.priceId,
      'line_items[0][quantity]': '1',
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
      client_reference_id: input.organizationId,
      'metadata[organizationId]': input.organizationId,
      'metadata[planId]': input.planId,
      'metadata[planKey]': input.planKey,
      'metadata[userId]': input.userId,
      'metadata[billingCycle]': input.billingCycle,
      'subscription_data[metadata][organizationId]': input.organizationId,
      'subscription_data[metadata][planId]': input.planId,
      'subscription_data[metadata][planKey]': input.planKey,
      'subscription_data[metadata][userId]': input.userId,
      'subscription_data[metadata][billingCycle]': input.billingCycle,
      ...(input.customerEmail ? { customer_email: input.customerEmail } : {}),
    });
    const res = await this.call('POST', '/checkout/sessions', form);
    return this.toSession(res);
  }

  async retrieveCheckoutSession(sessionId: string): Promise<StripeCheckoutSessionResult> {
    const res = await this.call('GET', `/checkout/sessions/${encodeURIComponent(sessionId)}`);
    return this.toSession(res);
  }

  async retrieveSubscription(subscriptionId: string): Promise<StripeSubscriptionInfo> {
    const res = await this.call('GET', `/subscriptions/${encodeURIComponent(subscriptionId)}`);
    const now = new Date();
    // Newer API versions moved the billing period from the subscription onto its items.
    const item = ((res.items as { data?: Record<string, unknown>[] } | undefined)?.data ?? [])[0] ?? {};
    return {
      id: String(res.id ?? ''),
      status: String(res.status ?? ''),
      customerId: typeof res.customer === 'string' ? res.customer : null,
      currentPeriodStart: unix(res.current_period_start ?? item.current_period_start, now),
      currentPeriodEnd: unix(res.current_period_end ?? item.current_period_end, new Date(now.getTime() + 30 * 86_400_000)),
      metadata: toStringRecord(res.metadata),
    };
  }

  /** Verifies `Stripe-Signature: t=...,v1=...` against raw request body using `STRIPE_WEBHOOK_SECRET`. */
  verifyWebhookSignature(rawBody: Buffer | string, signatureHeader: string | undefined): boolean {
    const secret = this.config.optional('STRIPE_WEBHOOK_SECRET');
    if (!secret || !signatureHeader) return false;
    const parts = signatureHeader.split(',').map((p) => p.trim());
    const timestamp = parts.find((p) => p.startsWith('t='))?.slice(2);
    const signatures = parts.filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
    if (!timestamp || signatures.length === 0) return false;
    const payload = `${timestamp}.${Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody}`;
    const expected = createHmac('sha256', secret).update(payload).digest('hex');
    return signatures.some((sig) => safeEqual(expected, sig));
  }

  private toSession(res: Record<string, unknown>): StripeCheckoutSessionResult {
    return {
      id: String(res.id ?? ''),
      url: String(res.url ?? ''),
      paymentStatus: String(res.payment_status ?? ''),
      status: String(res.status ?? ''),
      customerId: typeof res.customer === 'string' ? res.customer : null,
      subscriptionId: typeof res.subscription === 'string' ? res.subscription : null,
      paymentIntentId: typeof res.payment_intent === 'string' ? res.payment_intent : null,
      amountTotal: typeof res.amount_total === 'number' ? res.amount_total : 0,
      currency: typeof res.currency === 'string' ? res.currency.toUpperCase() : 'INR',
      metadata: toStringRecord(res.metadata),
    };
  }

  private async call(method: 'GET' | 'POST', path: string, form?: URLSearchParams): Promise<Record<string, unknown>> {
    if (!this.secretKey) {
      throw new ServiceUnavailableException({
        message: 'Stripe is not configured: STRIPE_SECRET_KEY is missing',
        code: 'BILLING_PROVIDER_NOT_CONFIGURED',
      });
    }
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}),
        },
        ...(form ? { body: form.toString() } : {}),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      this.logger.error(`Stripe request failed: ${(err as Error).message}`);
      throw new BadGatewayException({ message: 'Could not reach Stripe. Please try again.', code: 'BILLING_PROVIDER_ERROR' });
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const detail = pickText(json, 'error.message') ?? `HTTP ${res.status}`;
      this.logger.error(`Stripe rejected ${method} ${path}: ${detail}`);
      throw new BadGatewayException({ message: `Stripe rejected the request: ${detail}`, code: 'BILLING_PROVIDER_ERROR' });
    }
    return json;
  }
}
