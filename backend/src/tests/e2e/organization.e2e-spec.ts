import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);

/** Organization end to end: locations, logo upload, audit + activity for every section, deletion. */
describe('Organization (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let hqId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    viewer = await f.member('viewer@example.com', 'MEMBER');
  });

  afterAll(async () => {
    await f?.close();
  });

  describe('locations', () => {
    it('creates locations; the first is primary', async () => {
      const hq = await f.http
        .post(`${f.base}/locations`)
        .set(f.as(admin.token))
        .send({ name: 'Bengaluru HQ', addressLine1: '12 MG Road', city: 'Bengaluru', region: 'Karnataka', postalCode: '560001', country: 'in', timezone: 'Asia/Kolkata', phone: '+918041234567' })
        .expect(201);
      hqId = hq.body.id;
      expect(hq.body).toMatchObject({ name: 'Bengaluru HQ', country: 'IN', timezone: 'Asia/Kolkata', isPrimary: true, addressLine2: null });

      const ldn = await f.http
        .post(`${f.base}/locations`)
        .set(f.as(admin.token))
        .send({ name: 'London', addressLine1: '1 King St', city: 'London', country: 'GB' })
        .expect(201);
      expect(ldn.body.isPrimary).toBe(false);
    });

    it('validates and rejects duplicate names', async () => {
      await f.http.post(`${f.base}/locations`).set(f.as(admin.token)).send({ name: 'London', addressLine1: 'x', city: 'y', country: 'GB' }).expect(409)
        .expect(({ body }) => expect(body.code).toBe('LOCATION_EXISTS'));
      await f.http.post(`${f.base}/locations`).set(f.as(admin.token)).send({ name: 'Bad', addressLine1: 'x', city: 'y', country: 'ZZ' }).expect(400);
      await f.http.post(`${f.base}/locations`).set(f.as(admin.token)).send({ name: 'Bad', addressLine1: 'x', city: 'y', country: 'GB', phone: '123' }).expect(400);
      await f.http.post(`${f.base}/locations`).set(f.as(admin.token)).send({ name: 'Bad', city: 'y', country: 'GB' }).expect(400);
    });

    it('lists (primary first), searches, moves the primary flag and deletes', async () => {
      const list = await f.http.get(`${f.base}/locations`).set(f.as(viewer.token)).expect(200);
      expect(list.body).toMatchObject({ total: 2 });
      expect(list.body.items.map((l: { name: string }) => l.name)).toEqual(['Bengaluru HQ', 'London']);
      const search = await f.http.get(`${f.base}/locations?search=king`).set(f.as(viewer.token)).expect(200);
      expect(search.body.items.map((l: { name: string }) => l.name)).toEqual(['London']);

      const ldnId = search.body.items[0].id;
      await f.http.patch(`${f.base}/locations/${ldnId}`).set(f.as(admin.token)).send({ isPrimary: true, addressLine2: 'Floor 3' }).expect(200);
      const after = await f.http.get(`${f.base}/locations`).set(f.as(viewer.token)).expect(200);
      expect(after.body.items.map((l: { name: string; isPrimary: boolean }) => [l.name, l.isPrimary])).toEqual([
        ['London', true],
        ['Bengaluru HQ', false],
      ]);

      await f.http.delete(`${f.base}/locations/${ldnId}`).set(f.as(admin.token)).expect(200);
      const one = await f.http.get(`${f.base}/locations/${hqId}`).set(f.as(viewer.token)).expect(200);
      expect(one.body.isPrimary).toBe(true); // promoted
      await f.http.get(`${f.base}/locations/${ldnId}`).set(f.as(viewer.token)).expect(404);
    });

    it('needs org:update to write', async () => {
      await f.http.post(`${f.base}/locations`).set(f.as(viewer.token)).send({ name: 'X1', addressLine1: 'x', city: 'y', country: 'GB' }).expect(403);
      await f.http.patch(`${f.base}/locations/${hqId}`).set(f.as(viewer.token)).send({ city: 'Mysuru' }).expect(403);
      await f.http.delete(`${f.base}/locations/${hqId}`).set(f.as(viewer.token)).expect(403);
    });
  });

  describe('logo upload', () => {
    it('stores a sniffed image as a data URL and clears it', async () => {
      const res = await f.http.post(`${f.base}/branding/logo`).set(f.as(admin.token)).attach('file', PNG, { filename: 'logo.png', contentType: 'image/png' }).expect(201);
      expect(res.body.logoUrl).toMatch(/^data:image\/png;base64,/);
      const fav = await f.http.post(`${f.base}/branding/logo?variant=favicon`).set(f.as(admin.token)).attach('file', PNG, 'favicon.png').expect(201);
      expect(fav.body.faviconUrl).toMatch(/^data:image\/png;base64,/);

      const branding = await f.http.get(`${f.base}/branding`).set(f.as(viewer.token)).expect(200);
      expect(branding.body.logoUrl).toBe(res.body.logoUrl);

      await f.http.delete(`${f.base}/branding/logo`).set(f.as(admin.token)).expect(200)
        .expect(({ body }) => expect(body.logoUrl).toBeNull());
    });

    it('rejects non-images, scripted SVGs, missing files and viewers', async () => {
      await f.http.post(`${f.base}/branding/logo`).set(f.as(admin.token)).attach('file', Buffer.from('MZ not an image'), { filename: 'x.png', contentType: 'image/png' }).expect(400)
        .expect(({ body }) => expect(body.code).toBe('UNSUPPORTED_FILE_TYPE'));
      await f.http
        .post(`${f.base}/branding/logo`)
        .set(f.as(admin.token))
        .attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"></svg>'), 'x.svg')
        .expect(400)
        .expect(({ body }) => expect(body.code).toBe('UNSAFE_SVG'));
      const svg = await f.http
        .post(`${f.base}/branding/logo?variant=logoDark`)
        .set(f.as(admin.token))
        .attach('file', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>'), 'ok.svg')
        .expect(201);
      expect(svg.body.logoDarkUrl).toMatch(/^data:image\/svg\+xml;base64,/);
      await f.http.post(`${f.base}/branding/logo`).set(f.as(admin.token)).expect(400)
        .expect(({ body }) => expect(body.code).toBe('FILE_REQUIRED'));
      await f.http.post(`${f.base}/branding/logo?variant=banner`).set(f.as(admin.token)).attach('file', PNG, 'logo.png').expect(400);
      await f.http.post(`${f.base}/branding/logo`).set(f.as(viewer.token)).attach('file', PNG, 'logo.png').expect(403);
    });
  });

  it('audits organization-management writes and records activity', async () => {
    await f.http.patch(f.base).set(f.as(admin.token)).send({ legalName: 'Acme Corporation Ltd', industry: 'Software' }).expect(200);
    await f.http.patch(`${f.base}/localization`).set(f.as(admin.token)).send({ timezone: 'Europe/London', currency: 'GBP' }).expect(200);
    await f.http.patch(`${f.base}/branding`).set(f.as(admin.token)).send({ primaryColor: '#123456' }).expect(200);
    await f.http.put(`${f.base}/working-days`).set(f.as(admin.token)).send({ workingDays: [1, 2, 3, 4] }).expect(200);
    const hol = await f.http.post(`${f.base}/holidays`).set(f.as(admin.token)).send({ name: 'Founders Day', date: '2026-03-01' }).expect(201);
    await f.http.patch(`${f.base}/holidays/${hol.body.id}`).set(f.as(admin.token)).send({ recurring: true }).expect(200);
    await f.http.delete(`${f.base}/holidays/${hol.body.id}`).set(f.as(admin.token)).expect(200);
    await f.http.patch(`${f.base}/settings`).set(f.as(admin.token)).send({ timeFormat: '12h' }).expect(200);
    await f.flush();

    const audits = f.db.tables.auditLog.filter((a) => a.module === 'organization');
    const profile = audits.find((a) => a.entityType === 'Organization' && a.changedFields.includes('legalName'))!;
    expect(profile).toMatchObject({ entityId: f.orgId, actorUserId: admin.userId, oldValue: { legalName: null }, newValue: { legalName: 'Acme Corporation Ltd' } });
    expect(audits.find((a) => a.changedFields.includes('currency'))).toMatchObject({ oldValue: { currency: 'USD' }, newValue: { currency: 'GBP' } });
    expect(audits.find((a) => a.entityType === 'OrganizationBranding' && a.changedFields.includes('primaryColor'))).toBeTruthy();
    // Inline images are summarised, never copied into the audit log.
    expect(JSON.stringify(audits)).not.toContain('base64');
    expect(audits.filter((a) => a.entityType === 'Holiday').map((a) => a.action)).toEqual(['CREATE', 'UPDATE', 'DELETE']);
    expect(audits.filter((a) => a.entityType === 'OrganizationLocation').map((a) => a.action)).toEqual(['CREATE', 'CREATE', 'UPDATE', 'DELETE']);

    const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId).map((a) => a.description);
    expect(activity).toEqual(
      expect.arrayContaining([
        'updated the organization profile',
        'updated the organization localization',
        'updated the organization branding',
        'updated the organization working days',
        'updated the organization holidays',
        'updated the organization settings',
        'added location "Bengaluru HQ"',
        'updated location "London"',
        'removed location "London"',
      ]),
    );
  });

  it('only the owner deletes the organization, with the slug as confirmation', async () => {
    await f.http.delete(`${f.base}?confirm=acme-corp`).set(f.as(admin.token)).expect(403);
    await f.http.delete(`${f.base}?confirm=wrong`).set(f.as(f.owner.token)).expect(400)
      .expect(({ body }) => expect(body.code).toBe('CONFIRMATION_MISMATCH'));
    await f.http.delete(`${f.base}?confirm=acme-corp`).set(f.as(f.owner.token)).expect(200);
    expect(f.db.tables.organizationLocation).toHaveLength(0);
    await f.http.get(`${f.base}/locations`).set(f.as(f.owner.token)).expect(403);
  });
});
