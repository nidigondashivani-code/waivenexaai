import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DomainEventsService, type DomainEvent } from '../../common/events/domain-events.service.js';
import { getEventDefinition } from '../../common/events/event-catalog.js';
import { AppConfigService } from '../../config/app-config.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { DELIVERY_LEASE_MS, WebhookDeliveryService, type WebhookEnvelope } from './webhook-delivery.service.js';

/** Event types that are never fanned out (test sends target a single endpoint directly). */
const NOT_FANNED_OUT = new Set(['webhook.test']);
const WORKER_BATCH = 50;
const WORKER_CONCURRENCY = 10;

export function toEnvelope(event: DomainEvent): WebhookEnvelope {
  const { __target: _t, ...data } = (event.data ?? {}) as Record<string, unknown>;
  return {
    id: event.id,
    type: event.type,
    createdAt: event.occurredAt,
    organizationId: event.organizationId!,
    actor: event.actor ? { type: event.actor.type, id: event.actor.id, label: event.actor.label } : null,
    data,
  };
}

/**
 * Fans every organization domain event out to the organization's active endpoints subscribed to
 * it (or to "*"): one WebhookDelivery row per endpoint, attempted immediately.
 */
@Injectable()
export class WebhookDispatcher implements OnModuleInit {
  private readonly logger = new Logger('Webhooks');

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: DomainEventsService,
    private readonly delivery: WebhookDeliveryService,
  ) {}

  onModuleInit(): void {
    this.events.subscribe('webhooks', (event) => this.handle(event));
  }

  async handle(event: DomainEvent): Promise<void> {
    if (!event.organizationId || NOT_FANNED_OUT.has(event.type)) return;
    if (getEventDefinition(event.type)?.webhook === false) return;
    const webhooks = await this.prisma.webhook.findMany({
      where: { organizationId: event.organizationId, status: 'ACTIVE', OR: [{ events: { has: event.type } }, { events: { has: '*' } }] },
      select: { id: true, organizationId: true },
    });
    if (webhooks.length === 0) return;
    const deliveries = await this.delivery.enqueue(webhooks, toEnvelope(event));
    await Promise.all(
      deliveries.map((d) =>
        this.delivery.attempt(d.id).catch((err) => this.logger.error(`Delivery ${d.id} failed to run: ${(err as Error).message}`)),
      ),
    );
  }
}

/**
 * Retry worker: every WEBHOOK_WORKER_INTERVAL_MS picks deliveries whose next attempt is due (retries,
 * and fresh deliveries orphaned by a crashed process), claims each with a conditional update so
 * several replicas can run it safely, and attempts them. Not started in tests (call `runOnce`).
 */
@Injectable()
export class WebhookWorker implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('WebhookWorker');
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly delivery: WebhookDeliveryService,
  ) {}

  onApplicationBootstrap(): void {
    const interval = this.config.get('WEBHOOK_WORKER_INTERVAL_MS');
    if (this.config.get('NODE_ENV') === 'test' || !interval) return;
    this.timer = setInterval(() => void this.runOnce(), interval);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Processes one batch of due deliveries. Returns how many were attempted. */
  async runOnce(now = new Date()): Promise<number> {
    if (this.running) return 0;
    this.running = true;
    try {
      const due = await this.prisma.webhookDelivery.findMany({
        where: { status: { in: ['PENDING', 'RETRYING'] }, nextAttemptAt: { lte: now } },
        orderBy: { nextAttemptAt: 'asc' },
        take: WORKER_BATCH,
        select: { id: true, nextAttemptAt: true },
      });
      const claimed: string[] = [];
      for (const d of due) {
        const { count } = await this.prisma.webhookDelivery.updateMany({
          where: { id: d.id, nextAttemptAt: d.nextAttemptAt },
          data: { nextAttemptAt: new Date(now.getTime() + DELIVERY_LEASE_MS) },
        });
        if (count === 1) claimed.push(d.id);
      }
      for (let i = 0; i < claimed.length; i += WORKER_CONCURRENCY) {
        await Promise.all(
          claimed.slice(i, i + WORKER_CONCURRENCY).map((id) =>
            this.delivery.attempt(id).catch((err) => this.logger.error(`Delivery ${id} failed to run: ${(err as Error).message}`)),
          ),
        );
      }
      return claimed.length;
    } catch (err) {
      this.logger.error(`Worker run failed: ${(err as Error).message}`);
      return 0;
    } finally {
      this.running = false;
    }
  }
}
