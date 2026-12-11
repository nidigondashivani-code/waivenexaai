import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';

/**
 * Metered usage. Business modules report consumption here, never into their own tables:
 *   usage.increment(orgId, 'voice_minutes', 3)      // Voice AI, after a call
 *   usage.increment(orgId, 'ai_credits', tokens)     // any AI module
 *   usage.increment(orgId, 'whatsapp_messages', 1)   // WhatsApp AI
 * Billing compares the totals with the plan's limits.
 */
export const USAGE_METRICS = ['ai_credits', 'voice_minutes', 'whatsapp_messages', 'api_calls'] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

export const monthStart = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

@Injectable()
export class UsageService {
  private readonly logger = new Logger('Usage');

  constructor(private readonly prisma: PrismaService) {}

  async increment(organizationId: string, metric: UsageMetric, quantity = 1): Promise<void> {
    if (quantity <= 0) return;
    const periodStart = monthStart();
    try {
      await this.prisma.usageRecord.upsert({
        where: { organizationId_metric_periodStart: { organizationId, metric, periodStart } },
        create: { organizationId, metric, periodStart, quantity },
        update: { quantity: { increment: quantity } },
      });
    } catch (err) {
      this.logger.error(`Failed to record usage ${metric} for ${organizationId}: ${(err as Error).message}`);
    }
  }

  /** Totals for the month containing `at` (default: current month), every metric present. */
  async forPeriod(organizationId: string, at = new Date()): Promise<Record<UsageMetric, number>> {
    const rows = await this.prisma.usageRecord.findMany({ where: { organizationId, periodStart: monthStart(at) } });
    const totals = Object.fromEntries(USAGE_METRICS.map((m) => [m, 0])) as Record<UsageMetric, number>;
    for (const r of rows) if ((USAGE_METRICS as readonly string[]).includes(r.metric)) totals[r.metric as UsageMetric] = r.quantity;
    return totals;
  }
}
