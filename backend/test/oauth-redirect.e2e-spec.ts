import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MailService } from '../src/shared/services/mail/mail.service.js';
import { createFakePrisma } from './support/fake-prisma.js';
import { createMailMock } from './support/mail-mock.js';

const API = '/api/v1';
const KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET', 'MICROSOFT_TENANT_ID'] as const;

/** "Continue with Google / Microsoft" once credentials are configured: the API sends the browser to the provider. */
describe('OAuth sign-in redirect (e2e)', () => {
  let app: NestExpressApplication;
  let http: ReturnType<typeof request>;
  const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));

  beforeAll(async () => {
    Object.assign(process.env, {
      GOOGLE_CLIENT_ID: 'test-google-client.apps.googleusercontent.com',
      GOOGLE_CLIENT_SECRET: 'test-google-secret',
      MICROSOFT_CLIENT_ID: '00000000-0000-0000-0000-000000000001',
      MICROSOFT_CLIENT_SECRET: 'test-microsoft-secret',
      MICROSOFT_TENANT_ID: 'common',
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService).useValue(createFakePrisma())
      .overrideProvider(MailService).useValue(createMailMock())
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
    configureApp(app, { swagger: false });
    await app.init();
    http = request(app.getHttpServer());
  });

  afterAll(async () => {
    await app?.close();
    for (const k of KEYS) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('lists only the configured providers', async () => {
    const res = await http.get(`${API}/auth/oauth/providers`).expect(200);
    expect(res.body.providers).toEqual(expect.arrayContaining(['google', 'microsoft']));
    expect(res.body.providers).not.toContain('github');
  });

  it.each([
    ['google', 'https://accounts.google.com/o/oauth2/v2/auth', 'test-google-client.apps.googleusercontent.com'],
    ['microsoft', 'https://login.microsoftonline.com/common/oauth2/v2.0/authorize', '00000000-0000-0000-0000-000000000001'],
  ])('GET /auth/oauth/%s redirects to the provider with state, nonce and PKCE', async (provider, authorize, clientId) => {
    const res = await http.get(`${API}/auth/oauth/${provider}`).expect(302);
    const target = new URL(res.headers.location);
    expect(`${target.origin}${target.pathname}`).toBe(authorize);
    const q = target.searchParams;
    expect(q.get('client_id')).toBe(clientId);
    expect(q.get('redirect_uri')).toBe(`http://localhost:4000/api/v1/auth/oauth/${provider}/callback`);
    expect(q.get('response_type')).toBe('code');
    expect(q.get('scope')).toBe('openid email profile');
    expect(q.get('prompt')).toBe('select_account');
    expect(q.get('code_challenge_method')).toBe('S256');
    for (const key of ['state', 'nonce', 'code_challenge']) expect(q.get(key)?.length).toBeGreaterThanOrEqual(40);
    // The secret never leaves the server.
    expect(res.headers.location).not.toContain('secret');
    // The state/nonce/PKCE verifier is kept in an httpOnly cookie scoped to the callback.
    const cookie = (res.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith(`gavox_oidc_${provider}=`))!;
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toContain(`Path=/api/v1/auth/oauth/${provider}/callback`);
  });

  it('a callback without the matching state is refused and sent back to the app', async () => {
    const res = await http.get(`${API}/auth/oauth/google/callback?code=x&state=forged`).expect(302);
    const target = new URL(res.headers.location);
    expect(target.pathname).toBe('/auth/callback');
    expect(target.searchParams.get('status')).toBe('error');
    expect(target.searchParams.get('provider')).toBe('google');
  });
});
