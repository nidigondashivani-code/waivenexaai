import { SubscriptionGuard } from '#app/services/billing/subscription-guard.js';
import { Logger } from '#app/logs/logger.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { EncryptionService } from '#app/services/security/encryption.service.js';
import { AppConfigService } from '#app/config/app-config.service.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import { WebhookUrlError } from '#app/services/webhooks/exceptions/webhook-url.error.js';
import { assertSafeWebhookUrl, type UrlPolicy } from '#app/utils/webhooks/webhook-url.js';
import { WebhookDeliveriesRepository, type Webhook, type WebhookDelivery } from '#app/repositories/webhooks/webhook-deliveries.repository.js';
import { DELIVERY_HEADER, EVENT_HEADER, SIGNATURE_HEADER, signPayload } from '#app/utils/webhooks/webhook-signature.js';

/** Payload delivered to endpoints (`POST`, JSON). `id` is stable across retries and endpoints. */
export interface WebhookEnvelope {
  id: string;
  type: string;
  createdAt: string;
  organizationId: string;
  actor: { type: string; id: string | null; label: string | null } | null;
  data: Record<string, unknown>;
}

export const RESPONSE_SNIPPET_BYTES = 2048;
/** A claimed delivery is re-picked by the worker after this if its process died mid-attempt. */
export const DELIVERY_LEASE_MS = 60_000;
const MAX_BACKOFF_SECONDS = 24 * 3600;
const USER_AGENT = 'WaiveNexa-Webhooks/1.0';

/** Seconds to wait before attempt `attempt + 1`, after `attempt` failed. */
export function backoffSeconds(w: Pick<Webhook, 'backoff' | 'backoffBaseSeconds'>, attempt: number): number {
  const base = w.backoffBaseSeconds;
  const s = w.backoff === 'FIXED' ? base : w.backoff === 'LINEAR' ? base * attempt : base * 2 ** (attempt - 1);
  return Math.min(s, MAX_BACKOFF_SECONDS);
}

/** Headers sent with a delivery, minus the signature (shown in the delivery log). */
export function deliveryHeaders(w: Pick<Webhook, 'headers'>, d: Pick<WebhookDelivery, 'id' | 'event'>): Record<string, string> {
  const custom = (w.headers && typeof w.headers === 'object' && !Array.isArray(w.headers) ? w.headers : {}) as Record<string, string>;
  return {
    ...custom,
    'Content-Type': 'application/json',
    'User-Agent': USER_AGENT,
    [EVENT_HEADER]: d.event,
    [DELIVERY_HEADER]: d.id,
  };
}

/** Reads at most `limit` bytes of the body, then stops the download. */
async function readSnippet(res: Response, limit = RESPONSE_SNIPPET_BYTES): Promise<string> {
  if (!res.body) return '';
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
  const text = Buffer.concat(chunks).subarray(0, limit).toString('utf8');
  return size > limit ? `${text}…` : text;
}

function describeError(err: unknown, timeoutMs: number): string {
  const e = err as Error & { cause?: { code?: string; message?: string } };
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return `Timed out after ${timeoutMs} ms`;
  if (err instanceof WebhookUrlError) return err.message;
  const cause = e?.cause?.code ?? e?.cause?.message;
  return (cause ? `${e.message} (${cause})` : (e?.message ?? 'Request failed')).slice(0, 500);
}

/**
 * Performs one delivery attempt: SSRF check, HMAC signature, POST with timeout, records the outcome,
 * schedules the retry (fixed / linear / exponential backoff) and disables endpoints that keep failing.
 */
export class WebhookDeliveryService {
  private readonly logger = new Logger('Webhooks');

  constructor(
    private readonly repo: WebhookDeliveriesRepository,
    private readonly encryption: EncryptionService,
    private readonly config: AppConfigService,
    private readonly events: DomainEventsService,
    private readonly audit: AuditService,
    private readonly subscriptions?: SubscriptionGuard,
  ) {}

  urlPolicy(): UrlPolicy {
    return { allowPrivate: this.config.get('WEBHOOK_ALLOW_PRIVATE_URLS'), requireHttps: this.config.isProduction };
  }

  /** Creates one PENDING delivery per endpoint, leased to the caller (which attempts it right away). */
  async enqueue(webhooks: Pick<Webhook, 'id' | 'organizationId'>[], envelope: WebhookEnvelope): Promise<WebhookDelivery[]> {
    const leaseUntil = new Date(Date.now() + DELIVERY_LEASE_MS);
    return Promise.all(
      webhooks.map((w) =>
        this.repo.createDelivery({
          webhookId: w.id,
          organizationId: w.organizationId,
          eventId: envelope.id,
          event: envelope.type,
          payload: envelope,
          nextAttemptAt: leaseUntil,
        }),
      ),
    );
  }

  /**
   * Sends a delivery now. `manual` (test sends, redeliveries) ignores the endpoint's status, does not
   * retry and does not count towards auto-disable.
   */
  async attempt(deliveryId: string, opts: { manual?: boolean } = {}): Promise<WebhookDelivery> {
    const delivery = await this.repo.findDelivery(deliveryId);
    if (!delivery) throw new Error(`Delivery ${deliveryId} not found`);
    const webhook = await this.repo.findWebhook(delivery.webhookId);
    if (!webhook) throw new Error(`Webhook ${delivery.webhookId} not found`);

    try {
      await this.subscriptions?.operation(webhook.organizationId, true);
    } catch {
      return this.repo.updateDelivery(delivery.id, { status: 'FAILED', nextAttemptAt: null, error: 'Subscription check failed' });
    }
    if (!opts.manual && webhook.status !== 'ACTIVE') {
      return this.repo.updateDelivery(delivery.id, {
        status: 'FAILED',
        nextAttemptAt: null,
        error: `Not sent: the endpoint is ${webhook.status.toLowerCase()}`,
      });
    }

    const attempt = delivery.attempts + 1;
    const started = Date.now();
    let responseStatus: number | null = null;
    let responseBody: string | null = null;
    let error: string | null = null;
    try {
      await assertSafeWebhookUrl(webhook.url, this.urlPolicy());
      const body = JSON.stringify(delivery.payload);
      const secret = this.encryption.decrypt(webhook.secretEnc);
      const res = await globalThis.fetch(webhook.url, {
        method: 'POST',
        headers: { ...deliveryHeaders(webhook, delivery), [SIGNATURE_HEADER]: signPayload(secret, body) },
        body,
        redirect: 'manual',
        signal: AbortSignal.timeout(webhook.timeoutMs),
      });
      responseStatus = res.status;
      responseBody = await readSnippet(res).catch(() => null);
      if (res.status >= 300 && res.status < 400) error = 'Redirects are not followed: point the webhook at the final URL';
      else if (res.status >= 400) error = `Endpoint responded with HTTP ${res.status}`;
    } catch (err) {
      error = describeError(err, webhook.timeoutMs);
    }
    const durationMs = Date.now() - started;
    const ok = responseStatus !== null && responseStatus >= 200 && responseStatus < 300;
    const now = new Date();
    const final = ok || opts.manual || attempt >= webhook.maxAttempts;

    const updated = await this.repo.updateDelivery(delivery.id, {
      attempts: attempt,
      responseStatus,
      responseBody,
      error: ok ? null : error,
      durationMs,
      status: ok ? 'SUCCEEDED' : final ? 'FAILED' : 'RETRYING',
      deliveredAt: ok ? now : null,
      nextAttemptAt: final ? null : new Date(now.getTime() + backoffSeconds(webhook, attempt) * 1000),
    });

    if (!opts.manual) await this.recordOutcome(webhook, ok, now);
    return updated;
  }

  private async recordOutcome(webhook: Webhook, ok: boolean, now: Date): Promise<void> {
    const after = await this.repo.recordEndpointOutcome(webhook.id, ok, now);
    const limit = this.config.get('WEBHOOK_DISABLE_AFTER_FAILURES');
    if (ok || after.consecutiveFailures < limit || after.status !== 'ACTIVE') return;

    // Conditional update so concurrent attempts disable (and announce) only once.
    const count = await this.repo.disableIfActive(webhook.id);
    if (count !== 1) return;
    this.logger.warn(`Webhook ${webhook.id} disabled after ${after.consecutiveFailures} consecutive failures`);
    await this.audit.updated(
      'webhooks',
      'Webhook',
      { id: webhook.id, status: 'ACTIVE' },
      { id: webhook.id, status: 'DISABLED', consecutiveFailures: after.consecutiveFailures },
      webhook.organizationId,
    );
    this.events.publish(
      'webhook.disabled',
      webhook.organizationId,
      { id: webhook.id, url: webhook.url, failures: after.consecutiveFailures },
      { actor: { type: 'system', id: null, label: 'System' }, target: { type: 'webhook', id: webhook.id } },
    );
  }
}
