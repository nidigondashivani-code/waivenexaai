import 'reflect-metadata';
import { AppConfigService } from '#app/config/app-config.service.js';
import { loadEnvFiles } from '#app/config/load-env.js';
import { Logger } from '#app/logs/logger.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { SeedRepository } from '#app/repositories/seed/seed.repository.js';
import { CreditsRepository } from '#app/repositories/billing/credits.repository.js';
import { UsageRepository } from '#app/repositories/billing/usage.repository.js';
import { CreditService } from '#app/services/billing/credit.service.js';
import { UsageService } from '#app/services/billing/usage.service.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { hashPassword } from '#app/utils/password/password-hash.js';
import { seed, seedDemoData } from './seed.js';

async function main(): Promise<void> {
  loadEnvFiles();
  const logger = new Logger('Seed');
  const config = new AppConfigService();
  const prisma = new PrismaService(config);
  await prisma.start();
  try {
    const email = (config.optional('SUPER_ADMIN_EMAIL') ?? (config.isProduction ? undefined : 'superadmin@gavox.ai'))?.trim().toLowerCase();
    const password = config.optional('SUPER_ADMIN_PASSWORD') ?? (config.isProduction ? undefined : 'SuperAdmin@123!');
    if (email && password) {
      const passwordHash = await hashPassword(password);
      await prisma.user.upsert({
        where: { email },
        create: {
          email,
          name: 'GAVOX Super Admin',
          passwordHash,
          passwordChangedAt: new Date(),
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
          platformRole: 'SUPER_ADMIN',
        },
        update: {
          passwordHash,
          emailVerifiedAt: new Date(),
          status: 'ACTIVE',
          platformRole: 'SUPER_ADMIN',
        },
      });
      logger.log(`Super Admin account ready: ${email}`);
    }
    const { rolesAdded } = await seed(new SeedRepository(prisma), email);
    logger.log(`AI Developer role added to ${rolesAdded} organization(s)`);

    const credits = new CreditService(new CreditsRepository(prisma), new UsageService(new UsageRepository(prisma)), new DomainEventsService());
    const plans = await credits.plans();
    logger.log(`Subscription plans in the catalog: ${plans.map((p) => p.key).join(', ')}`);

    if (config.get('SEED_DEMO_DATA')) {
      const demo = await seedDemoData(new SeedRepository(prisma));
      logger.log(`Sample data: ${demo.leads} lead(s) and ${demo.tasks} task(s) added to ${demo.organizations} organization(s)`);
    }
  } finally {
    await prisma.stop();
  }
}

main().catch((err: Error) => {
  new Logger('Seed').error(err.message, err.stack);
  process.exit(1);
});
