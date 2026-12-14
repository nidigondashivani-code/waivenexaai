/**
 * PostgreSQL connection settings shared by the API (PrismaService), the Prisma CLI (prisma.config.ts)
 * and `npm run db:check`. Everything comes from environment variables — nothing is hard-coded.
 *
 *   DATABASE_URL               runtime connection (Supabase: transaction pooler, port 6543)
 *   DIRECT_URL                 Prisma CLI / migrations (Supabase: session pooler 5432 or the direct host)
 *   DATABASE_SSL_CA            path to a CA certificate to verify the server against (strict TLS);
 *                              Supabase: certs/supabase-ca-2021.crt (relative paths resolve from the service root)
 *   DATABASE_POOL_MAX          max pooled connections per API instance (default 10)
 *   DATABASE_CONNECT_TIMEOUT_MS  connection timeout (default 10000)
 *
 * Kept free of Nest/Prisma imports (and of non-erasable TypeScript) so plain Node can run it directly.
 */
import { readFileSync } from 'node:fs';
import { isAbsolute, resolve } from 'node:path';
import type { PoolConfig } from 'pg';

/** URL parameters handled here rather than by the driver (pg would otherwise send them as server settings). */
const MANAGED_PARAMS = ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'sslaccept', 'pgbouncer', 'connection_limit', 'uselibpqcompat'];

export interface DatabaseEnv {
  DATABASE_URL?: string;
  DIRECT_URL?: string;
  DATABASE_SSL_CA?: string;
  DATABASE_POOL_MAX?: string | number;
  DATABASE_CONNECT_TIMEOUT_MS?: string | number;
}

export class DatabaseConfigError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = 'DatabaseConfigError';
    this.code = code;
  }
}

/** Absolute path of the CA file; relative paths resolve from `baseDir` (the service root). */
export function resolveCaPath(caPath: string | undefined, baseDir: string): string | undefined {
  if (!caPath?.trim()) return undefined;
  return isAbsolute(caPath) ? caPath : resolve(baseDir, caPath);
}

/** Parses and sanity-checks a postgres URL. Throws DatabaseConfigError with a readable message. */
export function parseDatabaseUrl(name: string, value: string | undefined): URL {
  if (!value?.trim()) {
    throw new DatabaseConfigError('DATABASE_ENV_MISSING', `${name} is not set. Add it to services/authentication-service/.env.local (see .env.example).`);
  }
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    throw new DatabaseConfigError(
      'DATABASE_URL_INVALID',
      `${name} is not a valid URL. Expected postgresql://USER:PASSWORD@HOST:PORT/DATABASE — URL-encode special characters in the password (@ → %40, # → %23, / → %2F).`,
    );
  }
  if (url.protocol !== 'postgresql:' && url.protocol !== 'postgres:') {
    throw new DatabaseConfigError('DATABASE_URL_INVALID', `${name} must start with postgresql:// (got ${url.protocol}//).`);
  }
  if (!url.hostname) throw new DatabaseConfigError('DATABASE_URL_INVALID', `${name} has no host.`);
  if (!url.username) throw new DatabaseConfigError('DATABASE_URL_INVALID', `${name} has no user name.`);
  return url;
}

function intOr(value: string | number | undefined, fallback: number): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

/** Connection string without the parameters this module manages, plus the TLS mode it asked for. */
function stripManagedParams(url: URL): { connectionString: string; sslmode: string | null } {
  const copy = new URL(url.toString());
  const sslmode = copy.searchParams.get('sslmode');
  for (const p of MANAGED_PARAMS) copy.searchParams.delete(p);
  return { connectionString: copy.toString(), sslmode };
}

/**
 * node-postgres pool settings for the runtime connection.
 * TLS: with DATABASE_SSL_CA the server certificate is verified against that CA (and host name);
 * otherwise `sslmode=require|verify-full` verifies against Node's public CA store, and `sslmode=disable`
 * (or no sslmode, e.g. a local Docker Postgres) connects without TLS.
 */
export function buildPoolConfig(env: DatabaseEnv, baseDir: string): PoolConfig {
  const url = parseDatabaseUrl('DATABASE_URL', env.DATABASE_URL);
  const { connectionString, sslmode } = stripManagedParams(url);
  const caFile = resolveCaPath(env.DATABASE_SSL_CA, baseDir);

  let ssl: PoolConfig['ssl'] = false;
  if (caFile) {
    let ca: Buffer;
    try {
      ca = readFileSync(caFile);
    } catch {
      throw new DatabaseConfigError('DATABASE_SSL_CA_UNREADABLE', `DATABASE_SSL_CA points to ${caFile}, which can't be read.`);
    }
    ssl = { ca, rejectUnauthorized: true, servername: url.hostname };
  } else if (sslmode && sslmode !== 'disable') {
    if (sslmode === 'no-verify') throw new DatabaseConfigError('DATABASE_URL_INVALID', 'sslmode=no-verify disables certificate checks; set DATABASE_SSL_CA instead.');
    ssl = { rejectUnauthorized: true, servername: url.hostname };
  }

  return {
    connectionString,
    ssl,
    max: intOr(env.DATABASE_POOL_MAX, 10),
    connectionTimeoutMillis: intOr(env.DATABASE_CONNECT_TIMEOUT_MS, 10_000),
    idleTimeoutMillis: 30_000,
    // Keep long-lived sockets alive through NATs / load balancers.
    keepAlive: true,
    application_name: 'wavenexa-api',
  };
}

/**
 * URL for the Prisma CLI (migrate, db pull, studio): DIRECT_URL, else DATABASE_URL.
 * Migrations need a session-level connection, so a PgBouncer transaction-pooler URL is rejected.
 * With DATABASE_SSL_CA the schema engine verifies the server strictly (`sslcert` = trusted CA, `sslaccept=strict`).
 */
export function buildCliUrl(env: DatabaseEnv, baseDir: string): string {
  const name = env.DIRECT_URL?.trim() ? 'DIRECT_URL' : 'DATABASE_URL';
  const url = parseDatabaseUrl(name, env.DIRECT_URL?.trim() ? env.DIRECT_URL : env.DATABASE_URL);
  if (url.searchParams.get('pgbouncer') === 'true' || url.port === '6543') {
    throw new DatabaseConfigError(
      'DIRECT_URL_REQUIRED',
      `${name} points at a transaction pooler (PgBouncer / port 6543), which can't run migrations. Set DIRECT_URL to the session pooler (port 5432) or the direct database host.`,
    );
  }
  const caFile = resolveCaPath(env.DATABASE_SSL_CA, baseDir);
  if (caFile) {
    url.searchParams.set('sslmode', 'require');
    url.searchParams.set('sslcert', caFile);
    url.searchParams.set('sslaccept', 'strict');
    url.searchParams.delete('sslrootcert');
  }
  return url.toString();
}

/** `host:port/db` without credentials — safe to log. */
export function describeTarget(value: string | undefined): string {
  try {
    const u = new URL(value ?? '');
    return `${u.hostname}:${u.port || '5432'}${u.pathname}`;
  } catch {
    return '(invalid URL)';
  }
}

/** Removes connection strings (which may hold credentials) from free text. */
const redactUrls = (text: string) => text.replace(/postgres(ql)?:\/\/[^\s'"]+/gi, '[redacted-url]');

export interface DatabaseErrorInfo {
  code: string;
  message: string;
}

/**
 * Turns driver / Prisma / network errors into an actionable message (never includes credentials).
 * Covers: database unavailable, invalid credentials, connection timeout, TLS problems, missing configuration.
 */
export function describeDatabaseError(err: unknown): DatabaseErrorInfo {
  if (err instanceof DatabaseConfigError) return { code: err.code, message: err.message };
  const e = (err ?? {}) as { code?: string; message?: string; cause?: unknown; errors?: unknown[] };
  // pg wraps multi-address failures in AggregateError; Prisma wraps driver errors in `cause`.
  const inner = (e.errors?.[0] ?? e.cause) as { code?: string; message?: string } | undefined;
  const code = String(e.code ?? inner?.code ?? '');
  const text = redactUrls(`${e.message ?? ''} ${inner?.message ?? ''}`);

  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || (code === 'P1001' && /resolve|not found/i.test(text)))
    return { code: 'DATABASE_HOST_NOT_FOUND', message: 'The database host name could not be resolved. Check the host in DATABASE_URL (Supabase: Project Settings → Database → Connection string).' };
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'EHOSTUNREACH' || code === 'ENETUNREACH' || code === 'P1001')
    return { code: 'DATABASE_UNAVAILABLE', message: 'The database is unavailable: the server refused or dropped the connection. Check that it is running and reachable from this machine (IPv6-only hosts need IPv6 — use the Supabase pooler otherwise).' };
  if (code === 'ETIMEDOUT' || code === 'P1002' || /timeout|timed out/i.test(text))
    return { code: 'DATABASE_TIMEOUT', message: 'Connecting to the database timed out. Check network/firewall access to the host and port, or raise DATABASE_CONNECT_TIMEOUT_MS.' };
  if (code === '28P01' || code === 'P1000' || /password authentication failed/i.test(text))
    return { code: 'DATABASE_INVALID_CREDENTIALS', message: 'The database rejected the user name or password. Check DATABASE_URL (URL-encode special characters in the password).' };
  if (/tenant or user not found/i.test(text))
    return { code: 'DATABASE_INVALID_CREDENTIALS', message: 'The Supabase pooler does not know this user. The user must be postgres.<project-ref> and the host must match the project region.' };
  if (code === '28000' || /no pg_hba\.conf entry|not allowed/i.test(text))
    return { code: 'DATABASE_ACCESS_DENIED', message: 'The database refused this client (network restrictions or SSL required). Check the database network settings and sslmode.' };
  if (code === '3D000' || code === 'P1003')
    return { code: 'DATABASE_NOT_FOUND', message: 'The database named in DATABASE_URL does not exist.' };
  if (code === '53300' || /too many (clients|connections)|max client connections/i.test(text))
    return { code: 'DATABASE_TOO_MANY_CONNECTIONS', message: 'The database has no free connections. Use the pooled URL for DATABASE_URL and lower DATABASE_POOL_MAX.' };
  if (/self[- ]signed certificate|unable to verify|certificate|SSL|TLS/i.test(text) || /CERT|SSL/.test(code))
    return { code: 'DATABASE_TLS_ERROR', message: 'The TLS connection to the database failed verification. Set DATABASE_SSL_CA to the provider CA (Supabase: certs/supabase-ca-2021.crt).' };
  return { code: 'DATABASE_ERROR', message: `Database error${code ? ` (${code})` : ''}: ${redactUrls(e.message ?? 'unknown error')}` };
}
