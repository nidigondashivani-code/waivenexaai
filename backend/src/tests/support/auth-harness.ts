import { JwtService } from '#app/services/auth/jwt.service.js';
import { AuthService } from '#app/services/auth/auth.service.js';
import { EmailVerificationService } from '#app/services/auth/email-verification.service.js';
import { PasswordResetService } from '#app/services/auth/password-reset.service.js';
import { SessionService } from '#app/services/auth/session.service.js';
import { TokenService } from '#app/services/auth/token.service.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import { UnitOfWork } from '#app/prisma/unit-of-work.js';
import { SessionRepository } from '#app/repositories/auth/session.repository.js';
import { UserAccountRepository } from '#app/repositories/auth/user-account.repository.js';
import { EmailVerificationRepository } from '#app/repositories/auth/email-verification.repository.js';
import { PasswordResetRepository } from '#app/repositories/auth/password-reset.repository.js';
import { PermissionGrantsRepository } from '#app/repositories/common/permission-grants.repository.js';
import { createFakePrisma } from './fake-prisma.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { PermissionResolver } from '#app/services/rbac/permission-resolver.service.js';
import { CacheService } from '#app/services/cache/cache.service.js';
import { RedisService } from '#app/services/cache/redis.service.js';
import { createMailMock } from './mail-mock.js';
import { makeConfig } from './test-config.js';

/** Wires the real auth services against the in-memory Prisma fake and a mail mock. */
export function createAuthHarness(overrides: Record<string, string | number | boolean> = {}) {
  const db = createFakePrisma();
  const prisma = db as unknown as PrismaService;
  const config = makeConfig(overrides);
  const mail = createMailMock();
  const users = new UserAccountRepository(prisma);
  const sessions = new SessionService(new SessionRepository(prisma), new UnitOfWork(prisma), config);
  const jwt = new JwtService();
  const tokens = new TokenService(jwt, config);
  const emailVerification = new EmailVerificationService(new EmailVerificationRepository(prisma), users, config, mail);
  const passwordReset = new PasswordResetService(new PasswordResetRepository(prisma), users, config, mail, sessions);
  const cache = new CacheService(new RedisService(config));
  const events = new DomainEventsService();
  const permissions = new PermissionResolver(new PermissionGrantsRepository(prisma), cache);
  const auth = new AuthService(users, sessions, tokens, emailVerification, events, permissions);
  return { db, prisma, config, mail, sessions, jwt, tokens, emailVerification, passwordReset, auth, events, cache, permissions };
}

export const META = { ip: '127.0.0.1', userAgent: 'jest' };
export const STRONG_PASSWORD = 'Velvet-Orbit-73!';
