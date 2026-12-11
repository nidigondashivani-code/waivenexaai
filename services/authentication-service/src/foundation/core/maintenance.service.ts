import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { AppConfigService } from '../../config/app-config.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const HOUR = 3600_000;

/**
 * Housekeeping: prunes high-volume logs past LOG_RETENTION_DAYS (activity, API requests, webhook
 * deliveries, read notifications). Audit logs are never pruned here: they are a compliance record.
 * Safe to run on every replica (idempotent deletes).
 */
@Injectable()
export class MaintenanceService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('Maintenance');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => void this.prune(), 6 * HOUR);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async prune(): Promise<void> {
    const cutoff = new Date(Date.now() - this.config.get('LOG_RETENTION_DAYS') * 24 * HOUR);
    try {
      const [activity, requests, deliveries, notifications] = await Promise.all([
        this.prisma.activityLog.deleteMany({ where: { createdAt: { lt: cutoff } } }),
        this.prisma.apiRequestLog.deleteMany({ where: { createdAt: { lt: cutoff } } }),
        this.prisma.webhookDelivery.deleteMany({ where: { createdAt: { lt: cutoff }, status: { in: ['SUCCEEDED', 'FAILED'] } } }),
        this.prisma.notification.deleteMany({ where: { createdAt: { lt: cutoff }, readAt: { not: null } } }),
      ]);
      const total = activity.count + requests.count + deliveries.count + notifications.count;
      if (total > 0) this.logger.log(`Pruned ${total} log rows older than ${cutoff.toISOString()}`);
    } catch (err) {
      this.logger.error(`Prune failed: ${(err as Error).message}`);
    }
  }
}
