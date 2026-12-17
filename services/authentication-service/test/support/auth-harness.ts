import { JwtService } from '@nestjs/jwt';
import { AuthService } from '../../src/auth/services/auth.service.js';
import { EmailVerificationService } from '../../src/auth/services/email-verification.service.js';
import { PasswordResetService } from '../../src/auth/services/password-reset.service.js';
import { SessionService } from '../../src/auth/services/session.service.js';
import { TokenService } from '../../src/auth/services/token.service.js';
import type { PrismaService } from '../../src/prisma/prisma.service.js';
import { UnitOfWork } from '../../src/prisma/unit-of-work.js';
import { SessionRepository } from '../../src/auth/repositories/session.repository.js';
import { UserAccountRepository } from '../../src/auth/repositories/user-account.repository.js';
import { EmailVerificationRepository } from '../../src/auth/repositories/email-verification.repository.js';
import { PasswordResetRepository } from '../../src/auth/repositories/password-reset.repository.js';
import { PermissionGrantsRepository } from '../../src/common/repositories/permission-grants.repository.js';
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
