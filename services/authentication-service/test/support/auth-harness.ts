import { JwtService } from '@nestjs/jwt';
import { AuthService } from '../../src/auth/auth.service.js';
import { EmailVerificationService } from '../../src/auth/email-verification.service.js';
import { PasswordResetService } from '../../src/auth/password-reset.service.js';
import { SessionService } from '../../src/auth/session.service.js';
import { TokenService } from '../../src/auth/token.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { createFakePrisma } from './fake-prisma.js';
import { DomainEventsService } from '../../src/common/events/domain-events.service.js';
import { PermissionResolver } from '../../src/common/rbac/permission-resolver.service.js';
import { CacheService } from '../../src/common/cache/cache.service.js';
import { RedisService } from '../../src/common/cache/redis.service.js';
import { createMailMock } from './mail-mock.js';
import { makeConfig } from './test-config.js';

/** Wires the real auth services against the in-memory Prisma fake and a mail mock. */
export function createAuthHarness(overrides: Record<string, string | number | boolean> = {}) {
  const db = createFakePrisma();
  const prisma = db as unknown as PrismaService;
  const config = makeConfig(overrides);
  const mail = createMailMock();
  const sessions = new SessionService(prisma, config);
  const jwt = new JwtService();
  const tokens = new TokenService(jwt, config);
  const emailVerification = new EmailVerificationService(prisma, config, mail);
  const passwordReset = new PasswordResetService(prisma, config, mail, sessions);
  const cache = new CacheService(new RedisService(config));
  const events = new DomainEventsService();
  const permissions = new PermissionResolver(prisma, cache);
  const auth = new AuthService(prisma, sessions, tokens, emailVerification, events, permissions);
  return { db, prisma, config, mail, sessions, jwt, tokens, emailVerification, passwordReset, auth, events, cache, permissions };
}

export const META = { ip: '127.0.0.1', userAgent: 'jest' };
export const STRONG_PASSWORD = 'Velvet-Orbit-73!';
