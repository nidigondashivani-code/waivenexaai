import { describe, expect, it } from '@jest/globals';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCliUrl, buildPoolConfig, DatabaseConfigError, describeDatabaseError, describeTarget, parseDatabaseUrl } from '#app/database/database-config.js';

const POOLER = 'postgresql://postgres.ref:p%40ss%23word@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require';
const SESSION = 'postgresql://postgres.ref:p%40ss%23word@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres?sslmode=require';

describe('database-config', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wn-db-'));
  writeFileSync(join(dir, 'ca.crt'), '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----\n');

  describe('parseDatabaseUrl', () => {
    it('reports a missing variable', () => {
      expect(() => parseDatabaseUrl('DATABASE_URL', undefined)).toThrow(expect.objectContaining({ code: 'DATABASE_ENV_MISSING' }));
      expect(() => parseDatabaseUrl('DATABASE_URL', '  ')).toThrow(DatabaseConfigError);
    });

    it('rejects malformed URLs and other protocols, hinting at password encoding', () => {
      expect(() => parseDatabaseUrl('DATABASE_URL', 'not a url')).toThrow(/URL-encode/);
      expect(() => parseDatabaseUrl('DATABASE_URL', 'mysql://u:p@h/db')).toThrow(/postgresql:\/\//);
    });

    it('accepts encoded passwords', () => {
      expect(decodeURIComponent(parseDatabaseUrl('DATABASE_URL', POOLER).password)).toBe('p@ss#word');
    });
  });

  describe('buildPoolConfig', () => {
    it('strips pooler/TLS params and verifies TLS strictly against the CA file', () => {
      const cfg = buildPoolConfig({ DATABASE_URL: POOLER, DATABASE_SSL_CA: 'ca.crt', DATABASE_POOL_MAX: '5' }, dir);
      expect(cfg.connectionString).not.toMatch(/pgbouncer|sslmode/);
      expect(cfg.ssl).toMatchObject({ rejectUnauthorized: true, servername: 'aws-0-ap-southeast-1.pooler.supabase.com' });
      expect((cfg.ssl as { ca: Buffer }).ca.toString()).toContain('BEGIN CERTIFICATE');
      expect(cfg.max).toBe(5);
      expect(cfg.connectionTimeoutMillis).toBe(10_000);
    });

    it('uses the public CA store with sslmode=require and no TLS for local URLs', () => {
      expect(buildPoolConfig({ DATABASE_URL: SESSION }, dir).ssl).toMatchObject({ rejectUnauthorized: true });
      expect(buildPoolConfig({ DATABASE_URL: 'postgresql://u:p@localhost:5433/db' }, dir).ssl).toBe(false);
    });

    it('refuses to disable certificate checks and reports an unreadable CA', () => {
      expect(() => buildPoolConfig({ DATABASE_URL: 'postgresql://u:p@h/db?sslmode=no-verify' }, dir)).toThrow(/DATABASE_SSL_CA/);
      expect(() => buildPoolConfig({ DATABASE_URL: SESSION, DATABASE_SSL_CA: 'missing.crt' }, dir)).toThrow(
        expect.objectContaining({ code: 'DATABASE_SSL_CA_UNREADABLE' }),
      );
    });
  });

  describe('buildCliUrl', () => {
    it('prefers DIRECT_URL and pins the CA for the schema engine', () => {
      const url = new URL(buildCliUrl({ DATABASE_URL: POOLER, DIRECT_URL: SESSION, DATABASE_SSL_CA: 'ca.crt' }, dir));
      expect(url.port).toBe('5432');
      expect(url.searchParams.get('sslaccept')).toBe('strict');
      expect(url.searchParams.get('sslcert')).toBe(join(dir, 'ca.crt'));
    });

    it('rejects a transaction pooler for migrations', () => {
      expect(() => buildCliUrl({ DATABASE_URL: POOLER }, dir)).toThrow(expect.objectContaining({ code: 'DIRECT_URL_REQUIRED' }));
    });
  });

  it('describeTarget never includes credentials', () => {
    expect(describeTarget(POOLER)).toBe('aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres');
  });

  describe('describeDatabaseError', () => {
    it.each([
      [{ code: 'ECONNREFUSED' }, 'DATABASE_UNAVAILABLE'],
      [{ code: 'ENOTFOUND' }, 'DATABASE_HOST_NOT_FOUND'],
      [{ code: 'ETIMEDOUT' }, 'DATABASE_TIMEOUT'],
      [{ message: 'Connection terminated due to connection timeout' }, 'DATABASE_TIMEOUT'],
      [{ code: '28P01', message: 'password authentication failed for user "x"' }, 'DATABASE_INVALID_CREDENTIALS'],
      [{ message: 'Tenant or user not found' }, 'DATABASE_INVALID_CREDENTIALS'],
      [{ code: '3D000' }, 'DATABASE_NOT_FOUND'],
      [{ code: 'SELF_SIGNED_CERT_IN_CHAIN', message: 'self-signed certificate in certificate chain' }, 'DATABASE_TLS_ERROR'],
      [{ message: 'wrapped', cause: { code: 'ECONNREFUSED' } }, 'DATABASE_UNAVAILABLE'],
      [{ errors: [{ code: 'ETIMEDOUT' }] }, 'DATABASE_TIMEOUT'],
    ])('%o → %s', (err, code) => {
      expect(describeDatabaseError(err).code).toBe(code);
    });

    it('redacts connection strings from unknown errors', () => {
      const info = describeDatabaseError(new Error(`boom at ${POOLER}`));
      expect(info.code).toBe('DATABASE_ERROR');
      expect(info.message).not.toContain('p%40ss');
    });
  });
});
