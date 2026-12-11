import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Redis } from 'ioredis';
import { AppConfigService } from '../../config/app-config.service.js';

/** Shared Redis connection (null when REDIS_URL is unset — callers fall back to in-process state). */
@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly logger = new Logger('Redis');
  readonly client: Redis | null;
  private healthy = false;

  constructor(config: AppConfigService) {
    const url = config.get('REDIS_URL');
    if (!url) {
      this.client = null;
      return;
    }
    this.client = new Redis(url, {
      lazyConnect: false,
      maxRetriesPerRequest: 2,
      enableOfflineQueue: false,
      retryStrategy: (times) => Math.min(times * 500, 10_000),
    });
    this.client.on('ready', () => {
      this.healthy = true;
      this.logger.log('Connected');
    });
    this.client.on('error', (err) => {
      if (this.healthy) this.logger.error(`Connection error: ${err.message}`);
      this.healthy = false;
    });
  }

  /** True when a client exists and is currently connected. */
  get available(): boolean {
    return this.client !== null && this.healthy;
  }

  async ping(): Promise<'up' | 'down' | 'disabled'> {
    if (!this.client) return 'disabled';
    try {
      return (await this.client.ping()) === 'PONG' ? 'up' : 'down';
    } catch {
      return 'down';
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.client?.quit().catch(() => undefined);
  }
}
