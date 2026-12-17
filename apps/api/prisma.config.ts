import { fileURLToPath } from 'node:url';
import { defineConfig } from 'prisma/config';
import { buildCliUrl, DatabaseConfigError } from './src/database/database-config.ts';

// Prisma 7 no longer auto-loads env files — load them ourselves (Node >= 20.12).
// Same precedence as the API: real environment > .env.local > .env.
for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    /* file not present: rely on the real environment */
  }
}

const SERVICE_ROOT = fileURLToPath(new URL('.', import.meta.url));

/**
 * The CLI (migrate, db pull/push, studio) connects with DIRECT_URL — a session-level connection, which
 * migrations require — and falls back to DATABASE_URL. The running API uses DATABASE_URL (see src/database).
 * Prisma 7 moved connection URLs out of schema.prisma, so `url` / `directUrl` live here, not in the datasource block.
 */
function cliUrl(): string {
  const hasUrl = Boolean(process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim());
  // `prisma generate` / `validate` need no database: use a placeholder when nothing is configured.
  if (!hasUrl) return 'postgresql://unset:unset@localhost:5432/unset';
  try {
    return buildCliUrl(process.env, SERVICE_ROOT);
  } catch (err) {
    if (err instanceof DatabaseConfigError) {
      console.error(`\n✖ Database configuration error [${err.code}]: ${err.message}\n`);
      process.exit(1);
    }
    throw err;
  }
}

export default defineConfig({
  schema: '../../prisma/schema.prisma',
  migrations: { path: '../../prisma/migrations' },
  datasource: { url: cliUrl() },
});
