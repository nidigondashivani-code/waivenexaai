import { BadRequestException, NotFoundException } from '#app/utils/http-exceptions.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { EVENT_CATALOG, WEBHOOK_EVENT_TYPES } from '#app/events/event-catalog.js';
import { paginated } from '#app/dto/common/pagination.js';
import { EncryptionService } from '#app/services/security/encryption.service.js';
import type { Prisma, Webhook, WebhookDelivery } from '#app/prisma/generated/prisma/client.js';
import { AuditService } from '#app/services/audit/audit.service.js';
import type { CreateWebhookDto, ListDeliveriesQueryDto, ListWebhooksQueryDto, TestWebhookDto, UpdateWebhookDto } from '#app/dto/webhooks/webhook.dto.js';
import { deliveryHeaders, WebhookDeliveryService, type WebhookEnvelope } from './webhook-delivery.service.js';
import { toEnvelope } from './webhook-dispatcher.service.js';
import { DELIVERY_HEADER, EVENT_HEADER, SIGNATURE_HEADER, generateWebhookSecret } from '#app/utils/webhooks/webhook-signature.js';
import { WebhookUrlError } from '#app/services/webhooks/exceptions/webhook-url.error.js';
import { assertSafeWebhookUrl } from '#app/utils/webhooks/webhook-url.js';
import { WebhooksRepository } from '#app/repositories/webhooks/webhooks.repository.js';
import type { PlanAccessService } from '#app/services/billing/plan-access.service.js';

const MODULE = 'webhooks';
const DAY = 86_400_000;
const MAX_HEADERS = 20;
const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/;
const RESERVED_HEADERS = new Set(['host', 'content-length', 'content-type', 'user-agent', 'transfer-encoding', 'connection', 'expect', 'upgrade', 'te', 'trailer']);
const VALID_EVENTS = new Set(WEBHOOK_EVENT_TYPES);

export function toWebhookView(w: Webhook) {
  return {
    id: w.id,
    url: w.url,
    description: w.description ?? null,
    events: w.events,
    status: w.status,
    secretPrefix: w.secretPrefix,
    maxAttempts: w.maxAttempts,
    backoff: w.backoff,
    backoffBaseSeconds: w.backoffBaseSeconds,
    timeoutMs: w.timeoutMs,
    headers: (w.headers ?? {}) as Record<string, string>,
    consecutiveFailures: w.consecutiveFailures,
    lastDeliveryAt: w.lastDeliveryAt,
    lastSuccessAt: w.lastSuccessAt,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}
export type WebhookView = ReturnType<typeof toWebhookView>;

export function toDeliveryView(d: WebhookDelivery & { webhook?: { url: string } | null }) {
  return {
    id: d.id,
    webhookId: d.webhookId,
    webhookUrl: d.webhook?.url ?? null,
    eventId: d.eventId,
    event: d.event,
    status: d.status,
    attempts: d.attempts,
    responseStatus: d.responseStatus,
    durationMs: d.durationMs,
    error: d.error,
    nextAttemptAt: d.nextAttemptAt,
    deliveredAt: d.deliveredAt,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

/** Audit snapshot without the encrypted secret. */
const auditShape = (w: Webhook) => ({
  id: w.id,
  url: w.url,
  description: w.description,
  events: w.events,
  status: w.status,
  // Not named "secret…" so the audit diff shows rotations (the prefix is displayed in the UI anyway).
  signingKeyPrefix: w.secretPrefix,
  maxAttempts: w.maxAttempts,
  backoff: w.backoff,
  backoffBaseSeconds: w.backoffBaseSeconds,
  timeoutMs: w.timeoutMs,
  headers: w.headers,
});

/**
 * Webhook endpoints: CRUD with SSRF-checked URLs, encrypted signing secrets (shown once, rotatable),
 * retry policy and custom headers; delivery logs, test sends and redelivery.
 */
export class WebhooksService {
  constructor(
    private readonly repo: WebhooksRepository,
    private readonly encryption: EncryptionService,
    private readonly delivery: WebhookDeliveryService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
    private readonly planAccess?: PlanAccessService,
  ) {}

  /** Event types endpoints can subscribe to, grouped for the picker. */
  eventCatalog() {
    const groups = new Map<string, { type: string; description: string }[]>();
    for (const def of EVENT_CATALOG) {
      if (def.webhook === false) continue;
      groups.set(def.group, [...(groups.get(def.group) ?? []), { type: def.type, description: def.description }]);
    }
    return {
      wildcard: '*',
      groups: [...groups.entries()].map(([group, events]) => ({ group, events })),
      signature: { header: SIGNATURE_HEADER, eventHeader: EVENT_HEADER, deliveryHeader: DELIVERY_HEADER, algorithm: 'HMAC-SHA256', format: 't=<unix seconds>,v1=<hex digest of "<t>.<raw body>">' },
    };
  }

  async list(organizationId: string, q: ListWebhooksQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    return paginated(rows.map(toWebhookView), total, q);
  }

  async get(organizationId: string, id: string) {
    const w = await this.require(organizationId, id);
    const stats = await this.repo.deliveryStats(id, new Date(Date.now() - 30 * DAY));
    return {
      ...toWebhookView(w),
      stats: {
        windowDays: 30,
        succeeded: stats.SUCCEEDED ?? 0,
        failed: stats.FAILED ?? 0,
        retrying: stats.RETRYING ?? 0,
        pending: stats.PENDING ?? 0,
      },
    };
  }

  async create(organizationId: string, createdById: string | null, dto: CreateWebhookDto): Promise<{ webhook: WebhookView; secret: string }> {
    await this.planAccess?.assertFeature(organizationId, 'automation');
    const url = await this.checkUrl(dto.url);
    const { secret, prefix } = generateWebhookSecret();
    const row = await this.repo.create({
      organizationId,
      url,
      description: dto.description ?? null,
      events: normalizeEvents(dto.events),
      secretEnc: this.encryption.encrypt(secret),
      secretPrefix: prefix,
      status: dto.status ?? 'ACTIVE',
      maxAttempts: dto.maxAttempts ?? 6,
      backoff: dto.backoff ?? 'EXPONENTIAL',
      backoffBaseSeconds: dto.backoffBaseSeconds ?? 30,
      timeoutMs: dto.timeoutMs ?? 10_000,
      headers: normalizeHeaders(dto.headers ?? {}) as Prisma.InputJsonValue,
      createdById,
    });
    await this.audit.created(MODULE, 'Webhook', auditShape(row), organizationId);
    this.events.publish('webhook.created', organizationId, { id: row.id, url: row.url, events: row.events }, { target: { type: 'webhook', id: row.id } });
    return { webhook: toWebhookView(row), secret };
  }

  async update(organizationId: string, id: string, dto: UpdateWebhookDto): Promise<WebhookView> {
    const before = await this.require(organizationId, id);
    const url = dto.url !== undefined ? await this.checkUrl(dto.url) : undefined;
    const reactivated = dto.status === 'ACTIVE' && before.status !== 'ACTIVE';
    const after = await this.repo.update(id, {
      ...(url !== undefined ? { url } : {}),
      ...(dto.description !== undefined ? { description: dto.description } : {}),
      ...(dto.events !== undefined ? { events: normalizeEvents(dto.events) } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(reactivated ? { consecutiveFailures: 0 } : {}),
      ...(dto.maxAttempts !== undefined ? { maxAttempts: dto.maxAttempts } : {}),
      ...(dto.backoff !== undefined ? { backoff: dto.backoff } : {}),
      ...(dto.backoffBaseSeconds !== undefined ? { backoffBaseSeconds: dto.backoffBaseSeconds } : {}),
      ...(dto.timeoutMs !== undefined ? { timeoutMs: dto.timeoutMs } : {}),
      ...(dto.headers !== undefined ? { headers: normalizeHeaders(dto.headers) as Prisma.InputJsonValue } : {}),
    });
    await this.audit.updated(MODULE, 'Webhook', auditShape(before), auditShape(after), organizationId);
    this.events.publish('webhook.updated', organizationId, { id, url: after.url, status: after.status }, { target: { type: 'webhook', id } });
    return toWebhookView(after);
  }

  async rotateSecret(organizationId: string, id: string): Promise<{ webhook: WebhookView; secret: string }> {
    const before = await this.require(organizationId, id);
    const { secret, prefix } = generateWebhookSecret();
    const after = await this.repo.update(id, { secretEnc: this.encryption.encrypt(secret), secretPrefix: prefix });
    await this.audit.updated(MODULE, 'Webhook', auditShape(before), auditShape(after), organizationId);
    this.events.publish('webhook.secret_rotated', organizationId, { id, url: after.url }, { target: { type: 'webhook', id } });
    return { webhook: toWebhookView(after), secret };
  }

  async remove(organizationId: string, id: string) {
    const w = await this.require(organizationId, id);
    await this.repo.delete(id);
    await this.audit.deleted(MODULE, 'Webhook', auditShape(w), organizationId);
    this.events.publish('webhook.deleted', organizationId, { id, url: w.url }, { target: { type: 'webhook', id } });
    return { success: true };
  }

  /** Sends a `webhook.test` event to this endpoint only, now, and returns the outcome. */
  async test(organizationId: string, id: string, dto: TestWebhookDto) {
    const w = await this.require(organizationId, id);
    const event = this.events.publish(
      'webhook.test',
      organizationId,
      { ...(dto.data ?? {}), webhookId: w.id, url: w.url, message: 'This is a test event sent from GAVOX AI.' },
      { target: { type: 'webhook', id: w.id } },
    );
    const [created] = await this.delivery.enqueue([w], toEnvelope(event));
    return this.deliveryDetail(w, await this.delivery.attempt(created!.id, { manual: true }));
  }

  async deliveries(organizationId: string, q: ListDeliveriesQueryDto) {
    const [rows, total] = await this.repo.deliveryPage(organizationId, q);
    return paginated(rows.map(toDeliveryView), total, q);
  }

  async getDelivery(organizationId: string, deliveryId: string) {
    const d = await this.requireDelivery(organizationId, deliveryId);
    const w = await this.require(organizationId, d.webhookId);
    return this.deliveryDetail(w, d);
  }

  /** Re-sends the same event (same event id, so receivers can de-duplicate) as a new delivery. */
  async redeliver(organizationId: string, deliveryId: string) {
    const original = await this.requireDelivery(organizationId, deliveryId);
    const w = await this.require(organizationId, original.webhookId);
    const [created] = await this.delivery.enqueue([w], original.payload as unknown as WebhookEnvelope);
    return this.deliveryDetail(w, await this.delivery.attempt(created!.id, { manual: true }));
  }

  private deliveryDetail(w: Webhook, d: WebhookDelivery) {
    return {
      ...toDeliveryView({ ...d, webhook: { url: w.url } }),
      payload: d.payload,
      responseBody: d.responseBody,
      request: {
        method: 'POST',
        url: w.url,
        headers: { ...deliveryHeaders(w, d), [SIGNATURE_HEADER]: 't=<timestamp>,v1=<signature>' },
      },
    };
  }

  private async checkUrl(raw: string): Promise<string> {
    try {
      return (await assertSafeWebhookUrl(raw, this.delivery.urlPolicy())).toString();
    } catch (err) {
      if (err instanceof WebhookUrlError) throw new BadRequestException({ message: err.message, code: err.code, details: { field: 'url' } });
      throw err;
    }
  }

  private async require(organizationId: string, id: string): Promise<Webhook> {
    const w = await this.repo.findById(organizationId, id);
    if (!w) throw new NotFoundException({ message: 'Webhook not found', code: 'WEBHOOK_NOT_FOUND' });
    return w;
  }

  private async requireDelivery(organizationId: string, id: string) {
    const d = await this.repo.findDelivery(organizationId, id);
    if (!d) throw new NotFoundException({ message: 'Delivery not found', code: 'DELIVERY_NOT_FOUND' });
    return d;
  }
}

/** Validates event types; "*" subsumes everything else. */
export function normalizeEvents(events: string[]): string[] {
  if (events.includes('*')) return ['*'];
  const unknown = events.filter((e) => !VALID_EVENTS.has(e));
  if (unknown.length) {
    throw new BadRequestException({ message: `Unknown event type: ${unknown.join(', ')}`, code: 'WEBHOOK_EVENT_UNKNOWN', details: { field: 'events', events: unknown } });
  }
  return [...events].sort();
}

export function normalizeHeaders(input: Record<string, unknown>): Record<string, string> {
  const entries = Object.entries(input);
  const bad = (message: string) => new BadRequestException({ message, code: 'WEBHOOK_HEADERS_INVALID', details: { field: 'headers' } });
  if (entries.length > MAX_HEADERS) throw bad(`Use at most ${MAX_HEADERS} custom headers`);
  const out: Record<string, string> = {};
  for (const [name, value] of entries) {
    if (!HEADER_NAME.test(name)) throw bad(`"${name}" is not a valid header name`);
    const lower = name.toLowerCase();
    if (RESERVED_HEADERS.has(lower) || lower.startsWith('x-waivenexa-')) throw bad(`"${name}" is set by the platform and can't be overridden`);
    if (typeof value !== 'string' || value.length > 1000 || /[\r\n\0]/.test(value)) throw bad(`The value of "${name}" must be a single-line string of up to 1000 characters`);
    out[name] = value;
  }
  return out;
}
