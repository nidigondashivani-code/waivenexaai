import 'reflect-metadata';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-0123456789';
process.env.TOKEN_HASH_SECRET ??= 'test-token-hash-secret-test-token-hash-secret-0123';
process.env.FRONTEND_URL ??= 'http://localhost:3000';
process.env.COOKIE_SECURE ??= 'false';

// NestJS 12 packages are ESM while @nestjs/throttler (and passport) are still CommonJS and
// `require()` them. Under Jest's VM-modules loader that require(esm) is only allowed once the
// ESM package has finished evaluating, so evaluate it up front (plain Node does not need this).
await import('@nestjs/common');
await import('@nestjs/core');
await import('@nestjs/passport');
