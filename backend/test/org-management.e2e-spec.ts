import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { MailService } from '../src/shared/services/mail/mail.service.js';
import { createFakePrisma, type FakePrisma } from './support/fake-prisma.js';
import { createMailMock, type MailMock } from './support/mail-mock.js';
import { STRONG_PASSWORD } from './support/auth-harness.js';

const API = '/api/v1';

describe('Organization management (e2e, in-memory Prisma)', () => {
  let app: NestExpressApplication;
  let db: FakePrisma;
  let mail: MailMock;
  let http: ReturnType<typeof request>;
  let owner = '';
  let viewer = '';
  let orgId = '';
  const base = () => `${API}/organizations/${orgId}`;
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function signUp(email: string): Promise<string> {
    await http.post(`${API}/auth/register`).send({ organization: 'Initial organization', terms: true, confirmPassword: STRONG_PASSWORD, name: 'Test User', email, password: STRONG_PASSWORD }).expect(201);
    const res = await http.post(`${API}/auth/verify-email`).send({ email, code: mail.lastOtp(email) }).expect(200);
    return res.body.accessToken as string;
  }

  beforeAll(async () => {
    db = createFakePrisma();
    mail = createMailMock();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(MailService)
      .useValue(mail)
      .compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: ['error'] });
    configureApp(app, { swagger: false });
    await app.init();
    http = request(app.getHttpServer());

    owner = await signUp('owner@example.com');
    viewer = await signUp('viewer@example.com');
    const org = await http
      .post(`${API}/organizations`)
      .set(as(owner))
      .send({ name: 'Globex', country: 'in', timezone: 'Asia/Kolkata', currency: 'inr' })
      .expect(201);
    orgId = org.body.id;
    expect(org.body).toMatchObject({ country: 'IN', timezone: 'Asia/Kolkata', currency: 'INR', languages: ['en'] });

    const viewerUser = db.tables.user.find((u) => u.email === 'viewer@example.com')!;
    await db.membership.create({ data: { userId: viewerUser.id, organizationId: orgId, role: 'VIEWER' } });
  });

  afterAll(async () => {
    await app?.close();
  });

  it('reference data is public and cacheable', async () => {
    const res = await http.get(`${API}/reference/timezones`).expect(200);
    expect(res.headers['cache-control']).toBe('public, max-age=86400');
    expect(res.body.find((z: { code: string }) => z.code === 'Asia/Kolkata')).toMatchObject({ offset: '+05:30' });
    await http.get(`${API}/reference/countries`).expect(200);
    await http.get(`${API}/reference/currencies`).expect(200);
    await http.get(`${API}/reference/languages`).expect(200);
  });

  it('viewers can read but not write (org:update)', async () => {
    await http.get(`${base()}/branding`).set(as(viewer)).expect(200);
    await http.get(`${base()}/settings`).set(as(viewer)).expect(200);
    const denied = await http.patch(`${base()}/branding`).set(as(viewer)).send({ primaryColor: '#000000' }).expect(403);
    expect(denied.body.code).toBe('INSUFFICIENT_PERMISSIONS');
  });

  it('non-members get 403 NOT_A_MEMBER', async () => {
    const stranger = await signUp('stranger@example.com');
    const res = await http.get(`${base()}/branding`).set(as(stranger)).expect(403);
    expect(res.body.code).toBe('NOT_A_MEMBER');
  });

  it('owner updates profile, localization, branding, hours, working days, holidays and settings', async () => {
    const profile = await http
      .patch(base())
      .set(as(owner))
      .send({ legalName: 'Globex Corporation', website: 'https://globex.example' })
      .expect(200);
    expect(profile.body).toMatchObject({ legalName: 'Globex Corporation', role: 'OWNER' });

    const loc = await http
      .patch(`${base()}/localization`)
      .set(as(owner))
      .send({ languages: ['en', 'hi'], defaultLanguage: 'hi' })
      .expect(200);
    expect(loc.body).toMatchObject({ countryName: 'India', defaultLanguage: 'hi', languages: ['en', 'hi'] });

    const branding = await http.patch(`${base()}/branding`).set(as(owner)).send({ primaryColor: '#123456' }).expect(200);
    expect(branding.body.primaryColor).toBe('#123456');

    const hours = await http.get(`${base()}/business-hours`).set(as(owner)).expect(200);
    expect(hours.body.timezone).toBe('Asia/Kolkata');
    const days = hours.body.days.map((d: Record<string, unknown>) =>
      d.dayOfWeek === 6 ? { dayOfWeek: 6, isWorkingDay: true, opensAt: '10:00', closesAt: '13:00' } : {
        dayOfWeek: d.dayOfWeek, isWorkingDay: d.isWorkingDay, opensAt: d.opensAt, closesAt: d.closesAt,
      },
    );
    await http.put(`${base()}/business-hours`).set(as(owner)).send({ days }).expect(200);
    const wd = await http.get(`${base()}/working-days`).set(as(owner)).expect(200);
    expect(wd.body).toEqual({ workingDays: [1, 2, 3, 4, 5, 6] });
    await http.put(`${base()}/working-days`).set(as(owner)).send({ workingDays: [1, 2, 3, 4, 5] }).expect(200);

    const holiday = await http
      .post(`${base()}/holidays`)
      .set(as(owner))
      .send({ name: 'Republic Day', date: '2026-01-26', recurring: true })
      .expect(201);
    const list = await http.get(`${base()}/holidays?year=2027`).set(as(owner)).expect(200);
    expect(list.body.holidays[0]).toMatchObject({ name: 'Republic Day', occursOn: '2027-01-26' });
    await http.delete(`${base()}/holidays/${holiday.body.id}`).set(as(owner)).expect(200);

    const settings = await http
      .patch(`${base()}/settings`)
      .set(as(owner))
      .send({ dateFormat: 'DD/MM/YYYY', timeFormat: '12h' })
      .expect(200);
    expect(settings.body).toMatchObject({ dateFormat: 'DD/MM/YYYY', timeFormat: '12h' });
  });

  it('validation errors use the standard error shape', async () => {
    const res = await http
      .patch(`${base()}/localization`)
      .set(as(owner))
      .send({ timezone: 'Mars/Base', unknownField: 1 })
      .expect(400);
    expect(res.body).toMatchObject({ code: 'VALIDATION_FAILED', statusCode: 400 });
    expect(res.body.message).toEqual(
      expect.arrayContaining(['property unknownField should not exist', 'timezone must be a valid IANA time zone']),
    );
    await http.get(`${base()}/holidays?year=abc`).set(as(owner)).expect(400);
    await http.post(`${base()}/holidays`).set(as(owner)).send({ name: 'X', date: '26-01-2026' }).expect(400);
  });

  it('only the OWNER can delete, and only with ?confirm=<slug>', async () => {
    const adminUser = db.tables.user.find((u) => u.email === 'viewer@example.com')!;
    db.tables.membership.find((m) => m.userId === adminUser.id)!.role = 'ADMIN';
    const forbidden = await http.delete(`${base()}?confirm=globex`).set(as(viewer)).expect(403);
    expect(forbidden.body.code).toBe('INSUFFICIENT_ROLE');

    const mismatch = await http.delete(`${base()}?confirm=nope`).set(as(owner)).expect(400);
    expect(mismatch.body.code).toBe('CONFIRMATION_MISMATCH');

    await http.delete(`${base()}?confirm=globex`).set(as(owner)).expect(200);
    expect(db.tables.organization).toHaveLength(0);
    expect(db.tables.organizationBusinessHour).toHaveLength(0);
  });
});
