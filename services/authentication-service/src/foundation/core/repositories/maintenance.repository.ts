import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';

/** Bulk deletes for log housekeeping. */
@Injectable()
export class MaintenanceRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Deletes activity entries, API request logs, finished webhook deliveries and read notifications
   * created before `cutoff`. Returns the number of rows removed.
   */
  async pruneBefore(cutoff: Date): Promise<number> {
    const [activity, requests, deliveries, notifications] = await Promise.all([
      this.prisma.activityLog.deleteMany({ where: { createdAt: { lt: cutoff } } }),
      this.prisma.apiRequestLog.deleteMany({ where: { createdAt: { lt: cutoff } } }),
      this.prisma.webhookDelivery.deleteMany({ where: { createdAt: { lt: cutoff }, status: { in: ['SUCCEEDED', 'FAILED'] } } }),
      this.prisma.notification.deleteMany({ where: { createdAt: { lt: cutoff }, readAt: { not: null } } }),
    ]);
    return activity.count + requests.count + deliveries.count + notifications.count;
  }
}
