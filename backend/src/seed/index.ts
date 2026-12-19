import 'reflect-metadata';
import { AppConfigService } from '#app/config/app-config.service.js';
import { loadEnvFiles } from '#app/config/load-env.js';
import { Logger } from '#app/logs/logger.js';
import { PrismaService } from '#app/prisma/prisma.service.js';
import { SeedRepository } from '#app/repositories/seed/seed.repository.js';
import { seed } from './seed.js';

async function main(): Promise<void> {
  loadEnvFiles();
  const logger = new Logger('Seed');
  const config = new AppConfigService();
  const prisma = new PrismaService(config);
  await prisma.start();
  try {
    const email = config.optional('SUPER_ADMIN_EMAIL');
    const { rolesAdded, superAdmins } = await seed(new SeedRepository(prisma), email);
    logger.log(`AI Developer role added to ${rolesAdded} organization(s)`);
    if (email && !superAdmins) logger.warn('SUPER_ADMIN_EMAIL does not match a verified account; nobody was made Super Admin');
    else if (superAdmins) logger.log('Super Admin granted to SUPER_ADMIN_EMAIL');
  } finally {
    await prisma.stop();
  }
}

main().catch((err: Error) => {
  new Logger('Seed').error(err.message, err.stack);
  process.exit(1);
});
