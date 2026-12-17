import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { Prisma, Webhook, WebhookDelivery } from '../../../generated/prisma/client.js';

export type { Webhook, WebhookDelivery };
export type WebhookDeliveryUpdate = Prisma.WebhookDeliveryUncheckedUpdateInput;

/**
 * Data access for the delivery pipeline (dispatcher, delivery attempts, retry worker). Unlike
 * WebhooksRepository it is not request-scoped: it works on delivery / endpoint ids it was handed.
 */
@Injectable()
export class WebhookDeliveriesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Active endpoints of the organization subscribed to `eventType` (or to "*"). */
  subscribedEndpoints(organizationId: string, eventType: string) {
    return this.prisma.webhook.findMany({
      where: { organizationId, status: 'ACTIVE', OR: [{ events: { has: eventType } }, { events: { has: '*' } }] },
      select: { id: true, organizationId: true },
    });
  }

  createDelivery(data: {
    webhookId: string;
    organizationId: string;
    eventId: string;
    event: string;
    payload: unknown;
    nextAttemptAt: Date;
  }): Promise<WebhookDelivery> {
    return this.prisma.webhookDelivery.create({
      data: { ...data, payload: data.payload as Prisma.InputJsonValue, status: 'PENDING' },
    });
  }

  findDelivery(id: string) {
    return this.prisma.webhookDelivery.findUnique({ where: { id } });
  }

  findWebhook(id: string) {
    return this.prisma.webhook.findUnique({ where: { id } });
  }

  updateDelivery(id: string, data: WebhookDeliveryUpdate): Promise<WebhookDelivery> {
    return this.prisma.webhookDelivery.update({ where: { id }, data });
  }

  /** Records a delivery outcome on the endpoint (success resets the failure streak). */
  recordEndpointOutcome(id: string, ok: boolean, now: Date): Promise<Webhook> {
    return this.prisma.webhook.update({
      where: { id },
      data: ok
        ? { lastDeliveryAt: now, lastSuccessAt: now, consecutiveFailures: 0 }
        : { lastDeliveryAt: now, consecutiveFailures: { increment: 1 } },
    });
  }

  /** Conditional ACTIVE → DISABLED so concurrent attempts disable (and announce) only once. Returns rows changed. */
  async disableIfActive(id: string): Promise<number> {
    const { count } = await this.prisma.webhook.updateMany({ where: { id, status: 'ACTIVE' }, data: { status: 'DISABLED' } });
    return count;
  }

  /** Deliveries whose next attempt is due, oldest first. */
  due(now: Date, take: number) {
    return this.prisma.webhookDelivery.findMany({
      where: { status: { in: ['PENDING', 'RETRYING'] }, nextAttemptAt: { lte: now } },
      orderBy: { nextAttemptAt: 'asc' },
      take,
      select: { id: true, nextAttemptAt: true },
    });
  }

  /** Claims a due delivery by moving its lease, only if nobody else did first. Returns true when claimed. */
  async claim(id: string, expectedNextAttemptAt: Date | null, leaseUntil: Date): Promise<boolean> {
    const { count } = await this.prisma.webhookDelivery.updateMany({
      where: { id, nextAttemptAt: expectedNextAttemptAt },
      data: { nextAttemptAt: leaseUntil },
    });
    return count === 1;
  }
}
