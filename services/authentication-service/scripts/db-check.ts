/**
 * Verifies the database configuration and connectivity without changing anything.
 *   npm run db:check            (from services/authentication-service)
 *
 * 1. Required environment variables are present and well-formed (values are never printed).
 * 2. The runtime connection (DATABASE_URL) and the migration connection (DIRECT_URL) both work, with strict TLS.
 * 3. Reports the migration state: applied vs. local migrations (read-only).
 * Exit code 0 when both connections work, 1 otherwise. Runs on plain Node 24 (type stripping).
 */
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { buildPoolConfig, describeDatabaseError, describeTarget, DatabaseConfigError, parseDatabaseUrl } from '../src/prisma/database-config.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
process.chdir(ROOT);
for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    /* not present */
  }
}

const ok = (m: string) => console.log(`  ✔ ${m}`);
const warn = (m: string) => console.log(`  ! ${m}`);
const fail = (m: string) => console.log(`  ✖ ${m}`);
let failed = false;

console.log('\nEnvironment');
const required = ['DATABASE_URL'];
const recommended = ['DIRECT_URL', 'DATABASE_SSL_CA', 'SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
for (const name of required) {
  if (process.env[name]?.trim()) ok(`${name} is set`);
  else {
    fail(`${name} is missing — add it to .env.local (see .env.example)`);
    failed = true;
  }
}
for (const name of recommended) {
  if (process.env[name]?.trim()) ok(`${name} is set`);
  else warn(`${name} is not set`);
}
for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
  if (!process.env[name]?.trim()) continue;
  try {
    parseDatabaseUrl(name, process.env[name]);
  } catch (err) {
    fail((err as Error).message);
    failed = true;
  }
}
if (failed) {
  console.log('\nDatabase check failed: fix the configuration above.\n');
  process.exit(1);
}

async function probe(label: string, url: string): Promise<boolean> {
  console.log(`\n${label} → ${describeTarget(url)}`);
  let client: pg.Client | undefined;
  try {
    client = new pg.Client(buildPoolConfig({ ...process.env, DATABASE_URL: url }, ROOT));
    const started = performance.now();
    await client.connect();
    const { rows } = await client.query<{ version: string; user: string; db: string }>(
      `SELECT split_part(version(), ' ', 2) AS version, current_user AS user, current_database() AS db`,
    );
    const r = rows[0]!;
    ok(`connected in ${Math.round(performance.now() - started)} ms — PostgreSQL ${r.version}, database "${r.db}", user "${r.user}"`);
    // TLS state of *this* client's socket (the server-side pg_stat_ssl would describe the pooler's own hop).
    const socket = (client as unknown as { connection: { stream: { encrypted?: boolean; authorized?: boolean } } }).connection.stream;
    if (!socket.encrypted) warn('connection is not encrypted (fine for a local database only)');
    else if (socket.authorized) ok(`TLS, server certificate verified${process.env.DATABASE_SSL_CA ? ' against DATABASE_SSL_CA' : ''}`);
    else warn('TLS without certificate verification');
    return true;
  } catch (err) {
    const info = err instanceof DatabaseConfigError ? { code: err.code, message: err.message } : describeDatabaseError(err);
    fail(`[${info.code}] ${info.message}`);
    return false;
  } finally {
    await client?.end().catch(() => undefined);
  }
}

async function migrationState(url: string): Promise<void> {
  console.log('\nMigrations (read-only)');
  const local = readdirSync('prisma/migrations', { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  const client = new pg.Client(buildPoolConfig({ ...process.env, DATABASE_URL: url }, ROOT));
  try {
    await client.connect();
    const exists = await client.query(`SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS present`);
    const tables = await client.query<{ n: string }>(`SELECT count(*)::text AS n FROM information_schema.tables WHERE table_schema = 'public'`);
    if (!exists.rows[0].present) {
      warn(`no migrations applied yet (${tables.rows[0]!.n} table(s) in schema "public"); ${local.length} local migration(s) pending`);
      console.log('    apply with: npm run db:migrate:deploy');
      return;
    }
    const applied = await client.query<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }>(
      `SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at`,
    );
    const done = new Set(applied.rows.filter((r) => r.finished_at && !r.rolled_back_at).map((r) => r.migration_name));
    const failedRows = applied.rows.filter((r) => !r.finished_at && !r.rolled_back_at);
    const pending = local.filter((m) => !done.has(m));
    ok(`${done.size} migration(s) applied`);
    if (failedRows.length) {
      fail(`failed migration(s): ${failedRows.map((r) => r.migration_name).join(', ')} — fix, then run: npx prisma migrate resolve --rolled-back <name>`);
      failed = true;
    }
    if (pending.length) warn(`${pending.length} pending: ${pending.join(', ')} — apply with: npm run db:migrate:deploy`);
    else ok('database schema is up to date with prisma/migrations');
  } catch (err) {
    const info = describeDatabaseError(err);
    fail(`[${info.code}] ${info.message}`);
  } finally {
    await client.end().catch(() => undefined);
  }
}

const runtimeOk = await probe('Runtime connection (DATABASE_URL)', process.env.DATABASE_URL!);
const directUrl = process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL!;
const directOk = process.env.DIRECT_URL?.trim() ? await probe('Migration connection (DIRECT_URL)', directUrl) : runtimeOk;
if (directOk) await migrationState(directUrl);

if (!runtimeOk || !directOk || failed) {
  console.log('\nDatabase check failed.\n');
  process.exit(1);
}
console.log('\nDatabase check passed.\n');
