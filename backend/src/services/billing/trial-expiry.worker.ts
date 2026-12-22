import { Logger } from '#app/logs/logger.js';
import type { AppConfigService } from '#app/config/app-config.service.js';
import type { SubscriptionService } from './subscription.service.js';

const HOUR = 3600_000;

/**
 * Trial expiry scheduler: every hour (and once shortly after start-up) it marks trials whose end date
 * has passed EXPIRED. Hourly instead of daily so a 2-day trial never looks active for most of a third
 * day; access itself already stops at the exact end time because every check compares the date. Safe
 * on every replica: marking an expired trial twice changes nothing.
 */
export class TrialExpiryWorker {
  private readonly logger = new Logger('TrialExpiry');
  private timer: NodeJS.Timeout | null = null;
  private first: NodeJS.Timeout | null = null;

  constructor(
    private readonly subscriptions: SubscriptionService,
    private readonly config: AppConfigService,
  ) {}

  start(): void {
    if (this.config.get('NODE_ENV') === 'test') return;
    this.timer = setInterval(() => void this.run(), HOUR);
    this.timer.unref();
    this.first = setTimeout(() => void this.run(), 30_000);
    this.first.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    if (this.first) clearTimeout(this.first);
  }

  async run(): Promise<number> {
    try {
      const reminded = await this.subscriptions.remindExpiringTrials();
      if (reminded > 0) this.logger.log(`Reminded ${reminded} organization(s) that their trial ends within a day`);
      const expired = await this.subscriptions.expireTrials();
      if (expired > 0) this.logger.log(`Expired ${expired} trial or canceled subscription(s)`);
      return expired;
    } catch (err) {
      this.logger.error(`Trial expiry run failed: ${(err as Error).message}`);
      return 0;
    }
  }
}
