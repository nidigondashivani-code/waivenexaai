import 'reflect-metadata';
import { AppConfigService } from '#app/config/app-config.service.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { registerOAuthStrategies } from '#app/services/auth/strategies/oauth-strategies.js';
import { type MailService, SmtpMailService } from '#app/services/mail/mail.service.js';
import { createRepositories, type Repositories } from './repositories.js';
import { createServices, type Services } from './services.js';

/** Replacements for the real infrastructure (tests pass an in-memory database and a mail mock). */
export interface ContainerOptions {
  config?: AppConfigService;
  prisma?: PrismaService;
  mail?: MailService;
}

export interface Container {
  config: AppConfigService;
  prisma: PrismaService;
  mail: MailService;
  repositories: Repositories;
  services: Services;
  /** Connects to the database, subscribes event handlers and starts background workers. */
  start(): Promise<void>;
  /** Stops the workers and closes connections. Call after the HTTP server has closed. */
  stop(): Promise<void>;
}

/** The composition root: creates every object of the application exactly once, with plain constructors. */
export function createContainer(options: ContainerOptions = {}): Container {
  const config = options.config ?? new AppConfigService();
  const prisma = options.prisma ?? new PrismaService(config);
  const mail = options.mail ?? new SmtpMailService(config);
  const repositories = createRepositories(prisma);
  const services = createServices({ config, prisma, mail, repositories });
  const subscribers = [services.activityRecorder, services.webhookDispatcher, services.notificationRules, services.creditService];
  const workers = [services.webhookWorker, services.maintenanceService, services.knowledgeIndexer, services.trialExpiryWorker, repositories.emailVerificationRepository];

  return {
    config,
    prisma,
    mail,
    repositories,
    services,
    async start() {
      if (prisma instanceof PrismaService) await prisma.start();
      registerOAuthStrategies(config);
      for (const subscriber of subscribers) subscriber.start();
      for (const worker of workers) worker.start();
    },
    async stop() {
      for (const worker of workers) await worker.stop();
      await services.redisService.stop();
      if (prisma instanceof PrismaService) await prisma.stop();
    },
  };
}
