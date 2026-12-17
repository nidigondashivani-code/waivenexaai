import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';

/** Data access for metered usage records (one row per organization, metric and month). */
@Injectable()
export class UsageRepository {
  constructor(private readonly prisma: PrismaService) {}

  increment(organizationId: string, metric: string, periodStart: Date, quantity: number) {
    return this.prisma.usageRecord.upsert({
      where: { organizationId_metric_periodStart: { organizationId, metric, periodStart } },
      create: { organizationId, metric, periodStart, quantity },
      update: { quantity: { increment: quantity } },
    });
  }

  forPeriod(organizationId: string, periodStart: Date) {
    return this.prisma.usageRecord.findMany({ where: { organizationId, periodStart } });
  }
}
