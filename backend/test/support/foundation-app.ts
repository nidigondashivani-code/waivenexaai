import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '#prisma/prisma.service.js';
import { MailService } from '#shared/services/mail/mail.service.js';
import type { Role } from '#common/services/rbac/rbac.js';
import { createFakePrisma, type FakePrisma } from './fake-prisma.js';
import { createMailMock, type MailMock } from './mail-mock.js';
import { STRONG_PASSWORD } from './auth-harness.js';

export const API = '/api/v1';

export interface FoundationApp {
  app: NestExpressApplication;
  db: FakePrisma;
  mail: MailMock;
  http: ReturnType<typeof request>;
  /** Owner of `orgId` */
  owner: { token: string; userId: string; email: string };
  orgId: string;
  /** `${API}/organizations/${orgId}` */
  base: string;
  as: (token: string) => { Authorization: string };
  /** Registers + verifies a user and returns their access token. */
  signUp: (email: string, name?: string) => Promise<{ token: string; userId: string; email: string }>;
  /** Signs up a user and adds them to the organization with `role`. */
  member: (email: string, role: Role) => Promise<{ token: string; userId: string; email: string; membershipId: string }>;
  /** Wait for domain-event handlers (activity log, webhooks, notifications) to finish. */
  flush: () => Promise<void>;
  close: () => Promise<void>;
}

/**
 * Boots the real AppModule against the in-memory Prisma fake and a mail mock, with one organization
 * owned by owner@example.com. Use one per test file (beforeAll) — it is the same pipeline as production.
 */
export async function createFoundationApp(): Promise<FoundationApp> {
  const db = createFakePrisma();
  const mail = createMailMock();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .overrideProvider(MailService)
    .useValue(mail)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
  configureApp(app, { swagger: false });
  await app.init();
  const http = request(app.getHttpServer());
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  const signUp = async (email: string, name = 'Test User') => {
    await http.post(`${API}/auth/register`).send({ organization: 'Initial organization', terms: true, confirmPassword: STRONG_PASSWORD, name, email, password: STRONG_PASSWORD }).expect(201);
    const res = await http.post(`${API}/auth/verify-email`).send({ email, code: mail.lastOtp(email) }).expect(200);
    return { token: res.body.accessToken as string, userId: res.body.user.id as string, email };
  };

  const owner = await signUp('owner@example.com', 'Olivia Owner');
  const org = await http.post(`${API}/organizations`).set(as(owner.token)).send({ name: 'Acme Corp' }).expect(201);
  const orgId = org.body.id as string;

  const member = async (email: string, role: Role) => {
    const user = await signUp(email);
    const m = await db.membership.create({ data: { userId: user.userId, organizationId: orgId, role, status: 'ACTIVE' } });
    return { ...user, membershipId: m.id as string };
  };

  const flush = async () => {
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
  };

  return {
    app,
    db,
    mail,
    http,
    owner,
    orgId,
    base: `${API}/organizations/${orgId}`,
    as,
    signUp,
    member,
    flush,
    close: () => app.close(),
  };
}
