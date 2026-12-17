import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { Prisma, Webhook, WebhookDelivery } from '../../../generated/prisma/client.js';
import { ilike, pageArgs, sortArgs } from '../../../common/http/pagination.js';
import { WEBHOOK_SORT, type ListDeliveriesQueryDto, type ListWebhooksQueryDto } from '../dto/webhook.dto.js';

/** Data access for webhook endpoints and their deliveries, always scoped by organization. */
@Injectable()
export class WebhooksRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findPage(organizationId: string, q: ListWebhooksQueryDto): Promise<[Webhook[], number]> {
    const where: Prisma.WebhookWhereInput = {
      organizationId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.search ? { OR: [{ url: ilike(q.search) }, { description: ilike(q.search) }] } : {}),
    };
    return Promise.all([
      this.prisma.webhook.findMany({ where, orderBy: [sortArgs(q, WEBHOOK_SORT, 'createdAt'), { id: 'asc' }], ...pageArgs(q) }),
      this.prisma.webhook.count({ where }),
    ]);
  }

  findById(organizationId: string, id: string): Promise<Webhook | null> {
    return this.prisma.webhook.findFirst({ where: { id, organizationId } });
  }

  create(data: Prisma.WebhookUncheckedCreateInput): Promise<Webhook> {
    return this.prisma.webhook.create({ data });
  }

  update(id: string, data: Prisma.WebhookUncheckedUpdateInput): Promise<Webhook> {
    return this.prisma.webhook.update({ where: { id }, data });
  }

  delete(id: string): Promise<Webhook> {
    return this.prisma.webhook.delete({ where: { id } });
  }

  /** Delivery counts per status over the last `days`. */
  async deliveryStats(webhookId: string, since: Date): Promise<Record<string, number>> {
    const groups = await this.prisma.webhookDelivery.groupBy({
      by: ['status'],
      where: { webhookId, createdAt: { gte: since } },
      _count: true,
    });
    return Object.fromEntries(groups.map((g) => [g.status, g._count as unknown as number]));
  }

  async deliveryPage(organizationId: string, q: ListDeliveriesQueryDto): Promise<[(WebhookDelivery & { webhook: { url: string } })[], number]> {
    const where: Prisma.WebhookDeliveryWhereInput = {
      organizationId,
      ...(q.webhookId ? { webhookId: q.webhookId } : {}),
      ...(q.status ? { status: q.status } : {}),
      ...(q.event ? { event: q.event } : {}),
      ...(q.search && !q.event ? { event: ilike(q.search) } : {}),
    };
    return Promise.all([
      this.prisma.webhookDelivery.findMany({
        where,
        include: { webhook: { select: { url: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        ...pageArgs(q),
      }),
      this.prisma.webhookDelivery.count({ where }),
    ]);
  }

  findDelivery(organizationId: string, id: string) {
    return this.prisma.webhookDelivery.findFirst({ where: { id, organizationId }, include: { webhook: { select: { url: true } } } });
  }
}
