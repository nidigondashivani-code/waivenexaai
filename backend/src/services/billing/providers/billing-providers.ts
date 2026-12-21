import { BadGatewayException, BadRequestException, ServiceUnavailableException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { pickText } from '#app/utils/json-path.js';
import { AppConfigService } from '#app/config/app-config.service.js';

export type BillingProviderName = 'manual' | 'stripe' | 'razorpay';

export interface CheckoutRequest {
  organizationId: string;
  planId: string;
  planName: string;
  cycle: 'MONTHLY' | 'YEARLY';
  currency: string;
  /** Minor units, after discounts and proration */
  amount: number;
  customerEmail: string | null;
  couponCode: string | null;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSession {
  provider: BillingProviderName;
  id: string;
  /** Hosted payment page to send the browser to */
  url: string;
  expiresAt: Date | null;
}

/**
 * Payment gateway adapter. `manual` settles invoices offline (bank transfer, PO); gateways collect
 * payment on a hosted page. Add a gateway by implementing this interface.
 */
export interface BillingProvider {
  readonly name: BillingProviderName;
  /** True when the gateway's credentials are present */
  readonly configured: boolean;
  /** True when plan changes go through a hosted checkout instead of applying immediately */
  readonly hostedCheckout: boolean;
  createCheckoutSession(req: CheckoutRequest): Promise<CheckoutSession>;
  /** Reads a checkout back from the gateway (server-to-server) to confirm it was paid. */
  retrieveCheckout(id: string): Promise<CheckoutStatus>;
}

export interface CheckoutStatus {
  id: string;
  paid: boolean;
  organizationId: string | null;
  planId: string | null;
  cycle: string | null;
  couponCode: string | null;
  expectedAmount?: number;
  /** Minor units actually paid */
  amount: number;
  currency: string;
  methodLabel: string | null;
}

function notConfigured(name: string): never {
  throw new ServiceUnavailableException({
    message: `The ${name} billing provider is selected but its API keys are not configured`,
    code: 'BILLING_PROVIDER_NOT_CONFIGURED',
  });
}

class ManualProvider implements BillingProvider {
  readonly name = 'manual' as const;
  readonly configured = true;
  readonly hostedCheckout = false;
  createCheckoutSession(): Promise<CheckoutSession> {
    throw new BadRequestException({
      message: 'Manual billing applies plan changes directly and issues an invoice; there is no hosted checkout',
      code: 'CHECKOUT_NOT_AVAILABLE',
    });
  }

  retrieveCheckout(): Promise<CheckoutStatus> {
    throw new BadRequestException({ message: 'Manual billing has no checkout to confirm', code: 'CHECKOUT_NOT_AVAILABLE' });
  }
}

/** Stripe Checkout (https://docs.stripe.com/api/checkout/sessions/create), one payment for the period. */
class StripeProvider implements BillingProvider {
  readonly name = 'stripe' as const;
  readonly hostedCheckout = true;
  constructor(
    private readonly secretKey: string | undefined,
    private readonly logger: Logger,
  ) {}
  get configured() {
    return !!this.secretKey;
  }

  async createCheckoutSession(req: CheckoutRequest): Promise<CheckoutSession> {
    if (!this.secretKey) notConfigured('Stripe');
    const form = new URLSearchParams({
      mode: 'payment',
      // Stripe substitutes the session id so the dashboard can confirm the payment on return.
      success_url: `${req.successUrl}&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: req.cancelUrl,
      client_reference_id: req.organizationId,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': req.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': String(req.amount),
      'line_items[0][price_data][product_data][name]': `GAVOX AI ${req.planName} (${req.cycle === 'YEARLY' ? 'yearly' : 'monthly'})`,
      'metadata[organizationId]': req.organizationId,
      'metadata[planId]': req.planId,
      'metadata[expectedAmount]': String(req.amount),
      'metadata[cycle]': req.cycle,
      ...(req.couponCode ? { 'metadata[coupon]': req.couponCode } : {}),
      ...(req.customerEmail ? { customer_email: req.customerEmail } : {}),
    });
    const res = await gatewayFetch(this.logger, 'Stripe', 'https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.secretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    return {
      provider: 'stripe',
      id: String(res.id),
      url: String(res.url),
      expiresAt: typeof res.expires_at === 'number' ? new Date(res.expires_at * 1000) : null,
    };
  }

  async retrieveCheckout(id: string): Promise<CheckoutStatus> {
    if (!this.secretKey) notConfigured('Stripe');
    const res = await gatewayFetch(this.logger, 'Stripe', `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${this.secretKey}` },
    });
    const meta = (res.metadata ?? {}) as Record<string, string | undefined>;
    return {
      id: String(res.id),
      paid: res.payment_status === 'paid',
      organizationId: meta.organizationId ?? (typeof res.client_reference_id === 'string' ? res.client_reference_id : null),
      planId: meta.planId ?? null,
      cycle: meta.cycle ?? null,
      expectedAmount: meta.expectedAmount == null ? undefined : Number(meta.expectedAmount),
      couponCode: meta.coupon || null,
      amount: Number(res.amount_total ?? 0),
      currency: String(res.currency ?? '').toUpperCase(),
      methodLabel: 'Stripe Checkout',
    };
  }
}

/** Razorpay Payment Links (https://razorpay.com/docs/api/payments/payment-links/create-standard). */
class RazorpayProvider implements BillingProvider {
  readonly name = 'razorpay' as const;
  readonly hostedCheckout = true;
  constructor(
    private readonly keyId: string | undefined,
    private readonly keySecret: string | undefined,
    private readonly logger: Logger,
  ) {}
  get configured() {
    return !!this.keyId && !!this.keySecret;
  }

  async createCheckoutSession(req: CheckoutRequest): Promise<CheckoutSession> {
    if (!this.keyId || !this.keySecret) notConfigured('Razorpay');
    const expireBy = Math.floor(Date.now() / 1000) + 24 * 3600;
    const res = await gatewayFetch(this.logger, 'Razorpay', 'https://api.razorpay.com/v1/payment_links', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: req.amount,
        currency: req.currency,
        description: `GAVOX AI ${req.planName} (${req.cycle === 'YEARLY' ? 'yearly' : 'monthly'})`,
        reference_id: `${req.organizationId.slice(0, 8)}-${Date.now()}`,
        expire_by: expireBy,
        callback_url: req.successUrl,
        callback_method: 'get',
        ...(req.customerEmail ? { customer: { email: req.customerEmail }, notify: { email: true } } : {}),
        notes: { expectedAmount: String(req.amount), organizationId: req.organizationId, planId: req.planId, cycle: req.cycle, coupon: req.couponCode ?? '' },
      }),
    });
    return { provider: 'razorpay', id: String(res.id), url: String(res.short_url), expiresAt: new Date(expireBy * 1000) };
  }

  async retrieveCheckout(id: string): Promise<CheckoutStatus> {
    if (!this.keyId || !this.keySecret) notConfigured('Razorpay');
    const res = await gatewayFetch(this.logger, 'Razorpay', `https://api.razorpay.com/v1/payment_links/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}` },
    });
    const notes = (res.notes ?? {}) as Record<string, string | undefined>;
    return {
      id: String(res.id),
      paid: res.status === 'paid',
      organizationId: notes.organizationId ?? null,
      planId: notes.planId ?? null,
      cycle: notes.cycle ?? null,
      expectedAmount: notes.expectedAmount == null ? undefined : Number(notes.expectedAmount),
      couponCode: notes.coupon || null,
      amount: Number(res.amount_paid ?? 0),
      currency: String(res.currency ?? ''),
      methodLabel: 'Razorpay',
    };
  }
}

async function gatewayFetch(logger: Logger, name: string, url: string, init: RequestInit): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    logger.error(`${name} request failed: ${(err as Error).message}`);
    throw new BadGatewayException({ message: `Could not reach ${name}. Please try again.`, code: 'BILLING_PROVIDER_ERROR' });
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const detail = pickText(body, 'error.message', 'error.description') ?? `HTTP ${res.status}`;
    logger.error(`${name} rejected checkout: ${detail}`);
    throw new BadGatewayException({ message: `${name} rejected the checkout: ${detail}`, code: 'BILLING_PROVIDER_ERROR' });
  }
  return body;
}

/** Resolves the configured gateway (BILLING_PROVIDER + its keys). */
export class BillingProviderFactory {
  private readonly logger = new Logger('Billing');
  constructor(private readonly config: AppConfigService) {}

  get(): BillingProvider {
    const name = (this.config.optional('BILLING_PROVIDER') ?? 'manual') as BillingProviderName;
    if (name === 'stripe') return new StripeProvider(this.config.optional('STRIPE_SECRET_KEY'), this.logger);
    if (name === 'razorpay') {
      return new RazorpayProvider(this.config.optional('RAZORPAY_KEY_ID'), this.config.optional('RAZORPAY_KEY_SECRET'), this.logger);
    }
    return new ManualProvider();
  }
}
