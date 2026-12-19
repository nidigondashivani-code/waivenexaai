import 'reflect-metadata';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL ??= 'postgresql://test:test@localhost:5432/test';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-test-access-secret-0123456789';
process.env.TOKEN_HASH_SECRET ??= 'test-token-hash-secret-test-token-hash-secret-0123';
process.env.FRONTEND_URL ??= 'http://localhost:3000';
process.env.COOKIE_SECURE ??= 'false';
// The lowest cost bcrypt accepts: tests create many accounts.
process.env.BCRYPT_ROUNDS ??= '4';
