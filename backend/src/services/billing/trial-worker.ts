import type { PrismaService } from '#app/prisma/prisma.service.js';
import type { NotificationService } from '#app/services/notifications/notification.service.js';
import { effectiveStatus } from './subscription-guard.js';
import { Logger } from '#app/logs/logger.js';

const messages = {
  started: ['Your free trial is active', 'Explore your workspace. No credit card is required.'],
  day: ['24 hours or less remain', 'Review your usage and choose a plan to keep working.'],
  soon: ['2 hours or less remain', 'Upgrade soon to keep premium features available.'],
  ended: ['Your free trial has ended.', 'Upgrade your plan to continue using GAVOX AI.'],
  paid: ['Your subscription is active', 'Your organization can now use its approved plan.'],
};

export class TrialWorker {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  constructor(private readonly db: PrismaService, private readonly notifications: NotificationService) {}
  start() {
    const tick = () => {
      this.running ??= this.run().catch(() => new Logger('Trials').error('Trial notification cycle failed'))
        .finally(() => { this.running = undefined; });
    };
    tick();
    this.timer = setInterval(tick, 30000);
    this.timer.unref();
  }
  async stop() {
    clearInterval(this.timer);
    await this.running;
  }

  async run() {
    const now = Date.now();
    const due = (hours: number) => new Date(now + hours * 3600000);
    let cursor: string | undefined;
    for (;;) {
      const rows = await this.db.subscription.findMany({
        where: { trialUsed: true, ...(cursor ? { id: { gt: cursor } } : {}),
          OR: [
            { status: 'TRIAL_ACTIVE', OR: [
              { NOT: { trialNotices: { has: 'started' } } },
              { trialEndsAt: { lte: due(24), gt: due(2) }, NOT: { trialNotices: { has: 'day' } } },
              { trialEndsAt: { lte: due(2) }, NOT: { trialNotices: { has: 'soon' } } },
              { trialEndsAt: { lte: due(0) } },
            ] },
            { status: 'ACTIVE', OR: [
              { NOT: { trialNotices: { has: 'paid' } } }, { currentPeriodEnd: { lte: due(0) } },
            ] },
            { status: 'TRIAL_EXPIRED', NOT: { trialNotices: { has: 'ended' } } }] },
        orderBy: { id: 'asc' }, take: 100,
      });
      if (!rows.length) break;
      for (const sub of rows) {
        cursor = sub.id;
        const status = effectiveStatus(sub);
        const remaining = (sub.trialEndsAt?.getTime() ?? 0) - Date.now();
        const event = status === 'ACTIVE' ? 'paid' : status === 'TRIAL_EXPIRED' ? 'ended'
          : status !== 'TRIAL_ACTIVE' ? null : !sub.trialNotices.includes('started') ? 'started'
          : remaining <= 7200000 ? 'soon' : remaining <= 86400000 ? 'day' : null;
        if (status === sub.status && (!event || sub.trialNotices.includes(event))) continue;
        const claimed = await this.db.$transaction(async tx => {
          const { count } = await tx.subscription.updateMany({
            where: { id: sub.id, updatedAt: sub.updatedAt, status: sub.status, ...(event && { NOT: { trialNotices: { has: event } } }) },
            data: { status, ...(event && { trialNotices: { push: event } }) },
          });
          if (count && status !== sub.status) await tx.auditLog.create({ data: {
            organizationId: sub.organizationId, module: 'trials', action: 'UPDATE', entityId: sub.id,
            entityType: 'subscription', newValue: { status },
          } });
          return count;
        });
        if (!claimed || !event) continue;
        const [title, body] = messages[event];
        await this.notifications.notify({
          organizationId: sub.organizationId, category: 'billing', type: 'trial.' + event,
          title: 'GAVOX AI | ' + title, body: body + (event !== 'paid' && event !== 'ended' && sub.trialEndsAt
            ? ' Trial ends ' + sub.trialEndsAt.toUTCString() + '.' : ''),
          roles: ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER', 'VIEWER'], link: '/dashboard',
        });
      }
      if (rows.length < 100) break;
    }
  }
}
