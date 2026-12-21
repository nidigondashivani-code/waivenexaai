import { createHmac, timingSafeEqual } from 'node:crypto';
import { BadGatewayException, ServiceUnavailableException } from '#app/utils/http-exceptions.js';
import { Logger } from '#app/logs/logger.js';
import { pickText } from '#app/utils/json-path.js';
import type { AppConfigService } from '#app/config/app-config.service.js';

const API = 'https://api.razorpay.com/v1';

export interface RazorpaySubscription {
  id: string;
  /** created | authenticated | active | pending | halted | cancelled | completed | expired | paused */
  status: string;
  planId: string | null;
  customerId: string | null;
  currentStart: Date | null;
  currentEnd: Date | null;
  notes: Record<string, string>;
}

const unix = (v: unknown): Date | null => (typeof v === 'number' && v > 0 ? new Date(v * 1000) : null);

/** Reads a subscription as Razorpay sends it (API response or webhook entity). */
export function toRazorpaySubscription(raw: Record<string, unknown>): RazorpaySubscription {
  const notes = raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes) ? (raw.notes as Record<string, unknown>) : {};
  return {
    id: String(raw.id ?? ''),
    status: String(raw.status ?? ''),
    planId: typeof raw.plan_id === 'string' ? raw.plan_id : null,
    customerId: typeof raw.customer_id === 'string' ? raw.customer_id : null,
    currentStart: unix(raw.current_start),
    currentEnd: unix(raw.current_end),
    notes: Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, String(v)])),
  };
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a, 'utf8');
  const y = Buffer.from(b, 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Razorpay Subscriptions: plans, recurring subscriptions and the two signature checks. The key
 * secret and the webhook secret stay on the server; only the key id (public) goes to the browser.
 */
export class RazorpayGateway {
  private readonly logger = new Logger('Razorpay');
  constructor(private readonly config: AppConfigService) {}

  private get keySecret(): string | undefined {
    return this.config.optional('RAZORPAY_KEY_SECRET');
  }

  /** The public key id Razorpay Checkout needs in the browser. */
  get keyId(): string | undefined {
    return this.config.optional('RAZORPAY_KEY_ID');
  }

  get configured(): boolean {
    return !!this.keyId && !!this.keySecret;
  }

  get webhookConfigured(): boolean {
    return !!this.config.optional('RAZORPAY_WEBHOOK_SECRET');
  }

  /** A plan at Razorpay: a fixed amount charged every month or year. Returns its id. */
  async createPlan(input: { name: string; description: string; amount: number; currency: string; period: 'monthly' | 'yearly'; planKey: string }): Promise<string> {
    const res = await this.call('POST', '/plans', {
      period: input.period,
      interval: 1,
      item: { name: input.name, description: input.description.slice(0, 250), amount: input.amount, currency: input.currency },
      notes: { planKey: input.planKey },
    });
    return String(res.id);
  }

  /** A subscription the customer authorises in Razorpay Checkout. `totalCount` is the number of charges. */
  async createSubscription(input: { planId: string; totalCount: number; notes: Record<string, string> }): Promise<RazorpaySubscription> {
    return toRazorpaySubscription(
      await this.call('POST', '/subscriptions', { plan_id: input.planId, total_count: input.totalCount, quantity: 1, customer_notify: 1, notes: input.notes }),
    );
  }

  async fetchSubscription(id: string): Promise<RazorpaySubscription> {
    return toRazorpaySubscription(await this.call('GET', `/subscriptions/${encodeURIComponent(id)}`));
  }

  /** Cancels now, or at the end of the period that is already paid. */
  async cancelSubscription(id: string, atCycleEnd: boolean): Promise<RazorpaySubscription> {
    return toRazorpaySubscription(await this.call('POST', `/subscriptions/${encodeURIComponent(id)}/cancel`, { cancel_at_cycle_end: atCycleEnd ? 1 : 0 }));
  }

  /** Checkout success: Razorpay signs `payment_id|subscription_id` with the key secret. */
  verifyCheckoutSignature(paymentId: string, subscriptionId: string, signature: string): boolean {
    const secret = this.keySecret;
    if (!secret) return false;
    return safeEqual(createHmac('sha256', secret).update(`${paymentId}|${subscriptionId}`).digest('hex'), signature);
  }

  /** Webhooks: Razorpay signs the exact request body with the webhook secret (X-Razorpay-Signature). */
  verifyWebhookSignature(rawBody: Buffer | string, signature: string | undefined): boolean {
    const secret = this.config.optional('RAZORPAY_WEBHOOK_SECRET');
    if (!secret || !signature) return false;
    return safeEqual(createHmac('sha256', secret).update(rawBody).digest('hex'), signature);
  }

  private async call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Record<string, unknown>> {
    if (!this.keyId || !this.keySecret) {
      throw new ServiceUnavailableException({
        message: 'Razorpay is selected for billing but RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET are not configured',
        code: 'BILLING_PROVIDER_NOT_CONFIGURED',
      });
    }
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`,
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      this.logger.error(`Razorpay request failed: ${(err as Error).message}`);
      throw new BadGatewayException({ message: 'Could not reach Razorpay. Please try again.', code: 'BILLING_PROVIDER_ERROR' });
    }
    const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) {
      const detail = pickText(json, 'error.description', 'error.message') ?? `HTTP ${res.status}`;
      this.logger.error(`Razorpay rejected ${method} ${path}: ${detail}`);
      throw new BadGatewayException({ message: `Razorpay rejected the request: ${detail}`, code: 'BILLING_PROVIDER_ERROR' });
    }
    return json;
  }
}
