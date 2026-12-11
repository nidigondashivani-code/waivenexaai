import { defineConfig } from 'prisma/config';

// Prisma 7 no longer auto-loads .env — load it ourselves (Node >= 20.12).
try {
  process.loadEnvFile('.env');
} catch {
  /* no .env file: rely on the real environment */
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // Fallback lets `prisma generate` / `prisma validate` run without a database.
    url:
      process.env.DATABASE_URL ??
      'postgresql://wavenexa:wavenexa@localhost:5433/wavenexa_auth?schema=public',
  },
});
