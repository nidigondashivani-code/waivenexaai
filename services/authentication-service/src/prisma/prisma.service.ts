import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import { AppConfigService } from '../config/app-config.service.js';
import { buildPoolConfig, describeDatabaseError, describeTarget, type DatabaseErrorInfo } from './database-config.js';

/** Service root (…/services/authentication-service) for both src/ and dist/ layouts. */
const SERVICE_ROOT = fileURLToPath(new URL('../..', import.meta.url));

export type DatabaseHealth = { status: 'up'; latencyMs: number } | ({ status: 'down'; latencyMs: number } & DatabaseErrorInfo);

/**
 * Prisma Client over node-postgres (driver adapter) with a bounded pool, strict TLS and readable connection errors.
 * Supabase: DATABASE_URL is the transaction pooler; migrations use DIRECT_URL via prisma.config.ts.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly target: string;

  constructor(private readonly config: AppConfigService) {
    const pool = buildPoolConfig(
      {
        DATABASE_URL: config.get('DATABASE_URL'),
        DATABASE_SSL_CA: config.get('DATABASE_SSL_CA'),
        DATABASE_POOL_MAX: config.get('DATABASE_POOL_MAX'),
        DATABASE_CONNECT_TIMEOUT_MS: config.get('DATABASE_CONNECT_TIMEOUT_MS'),
      },
      SERVICE_ROOT,
    );
    super({ adapter: new PrismaPg(pool) });
    this.target = describeTarget(config.get('DATABASE_URL'));
  }

  async onModuleInit(): Promise<void> {
    const health = await this.check();
    if (health.status === 'up') {
      this.logger.log(`Connected to PostgreSQL at ${this.target} (${health.latencyMs} ms)`);
      return;
    }
    const msg = `Could not connect to PostgreSQL at ${this.target} [${health.code}]: ${health.message}`;
    // Production fails fast so the orchestrator restarts / alerts; development keeps serving (e.g. /docs).
    if (this.config.isProduction) throw new Error(msg);
    this.logger.error(msg);
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }

  /** Round-trip `SELECT 1`; never throws. Used at boot and by GET /health/db. */
  async check(): Promise<DatabaseHealth> {
    const started = performance.now();
    try {
      await this.$queryRaw`SELECT 1`;
      return { status: 'up', latencyMs: Math.round(performance.now() - started) };
    } catch (err) {
      return { status: 'down', latencyMs: Math.round(performance.now() - started), ...describeDatabaseError(err) };
    }
  }
}
