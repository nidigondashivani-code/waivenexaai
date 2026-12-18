import { afterAll, beforeAll, describe, expect, it, jest } from '@jest/globals';
import type { FoundationApp } from './support/foundation-app.js';

// SMS is configured for this suite (WhatsApp is not); env must be set before the app module loads.
process.env.TWILIO_ACCOUNT_SID = 'AC' + '1'.repeat(32);
process.env.TWILIO_AUTH_TOKEN = 't'.repeat(32);
process.env.TWILIO_SMS_FROM = '+15005550006';
delete process.env.TWILIO_WHATSAPP_FROM;
const { createFoundationApp } = await import('./support/foundation-app.js');
const { DomainEventsService } = await import('../src/common/services/events/domain-events.service.js');
const { NotificationService } = await import('../src/modules/notifications/services/notification.service.js');

type FetchArgs = [input: string | URL | Request, init?: RequestInit];

/**
 * Notifications end to end: the header notification center contract, preferences with channel
 * availability, fan-out by preference (email, SMS via Twilio, push not configured), event rules,
 * announcements, RBAC, audit and activity.
 */
describe('Notifications (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let member: Awaited<ReturnType<FoundationApp['member']>>;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let events: InstanceType<typeof DomainEventsService>;
  let fetchMock: jest.Mock<(...args: FetchArgs) => Promise<Response>>;

  const publishAs = async (type: string, data: Record<string, unknown>, actor: { id: string; label: string } | null) => {
    events.publish(type, f.orgId, data, {
      actor: actor ? { type: 'user', id: actor.id, label: actor.label } : { type: 'system', id: null, label: 'System' },
    });
    await f.flush();
  };

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    member = await f.member('member@example.com', 'MEMBER');
    viewer = await f.member('viewer@example.com', 'VIEWER');
    events = f.app.get(DomainEventsService);
    fetchMock = jest.fn<(...args: FetchArgs) => Promise<Response>>(async () => new Response('{"sid":"SM1"}', { status: 201 }));
    jest.spyOn(globalThis, 'fetch').mockImplementation(fetchMock as unknown as typeof fetch);
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    await f?.close();
  });

  it('turns domain events into notifications for the right people (never the actor of a broadcast)', async () => {
    await publishAs('user.invited', { email: 'new@example.com', roleName: 'Manager' }, { id: f.owner.userId, label: f.owner.email });
    const invited = f.db.tables.notification.filter((n) => n.type === 'user.invited');
    expect(invited.map((n) => n.userId)).toEqual([admin.userId]);
    expect(invited[0]).toMatchObject({
      organizationId: f.orgId,
      category: 'team',
      title: 'new@example.com was invited',
      body: 'owner@example.com invited new@example.com as Manager.',
      link: '/dashboard/users',
    });

    await publishAs('user.role_changed', { userId: member.userId, email: member.email, roleName: 'Manager' }, { id: admin.userId, label: admin.email });
    expect(f.db.tables.notification.filter((n) => n.type === 'user.role_changed').map((n) => n.userId)).toEqual([member.userId]);

    await publishAs('billing.payment_failed', { number: 'INV-7' }, null);
    const billing = f.db.tables.notification.filter((n) => n.type === 'billing.payment_failed');
    expect(billing.map((n) => n.userId)).toEqual([f.owner.userId]); // only billing:manage (owner)
    expect(billing[0].severity).toBe('CRITICAL');

    await publishAs('webhook.disabled', { url: 'https://hooks.example.com', failures: 15 }, null);
    expect(f.db.tables.notification.filter((n) => n.type === 'webhook.disabled').map((n) => n.userId).sort()).toEqual(
      [f.owner.userId, admin.userId].sort(),
    );
    // Events without a rule notify nobody.
    const before = f.db.tables.notification.length;
    await publishAs('department.created', { name: 'Sales' }, { id: admin.userId, label: admin.email });
    expect(f.db.tables.notification).toHaveLength(before);
  });

  it('delivers by preference: email for billing and developer by default, in-app only for team', async () => {
    const owner = f.db.tables.user.find((u) => u.id === f.owner.userId)!;
    const subjects = f.mail.send.mock.calls.filter(([m]) => m.to === owner.email && m.kind === 'notification').map(([m]) => m.subject);
    expect(subjects).toEqual(['A payment failed', 'A webhook endpoint was disabled']);
    expect(f.mail.last(owner.email, 'notification').actionUrl).toBe('http://localhost:3000/dashboard/webhooks');
    const billing = f.db.tables.notification.find((n) => n.type === 'billing.payment_failed')!;
    expect(billing.deliveries).toEqual([expect.objectContaining({ channel: 'email', status: 'sent' })]);
    // "team" defaults to in-app only.
    const invited = f.db.tables.notification.find((n) => n.type === 'user.invited')!;
    expect(invited.deliveries).toEqual([]);
  });

  it('serves the notification center: list, filters, unread count, read, unread, read-all, delete', async () => {
    const svc = f.app.get(NotificationService);
    for (const [i, severity] of (['INFO', 'WARNING', 'CRITICAL'] as const).entries()) {
      await svc.notify({ organizationId: f.orgId, userIds: [viewer.userId], category: i === 2 ? 'security' : 'system', type: 'test.event', title: `Note ${i}`, severity });
    }
    const page = await f.http.get(`${f.base}/notifications?pageSize=2`).set(f.as(viewer.token)).expect(200);
    expect(page.body).toMatchObject({ total: 3, page: 1, pageSize: 2, pageCount: 2 });
    expect(page.body.items.map((n: { title: string }) => n.title)).toEqual(['Note 2', 'Note 1']);
    expect(Object.keys(page.body.items[0]).sort()).toEqual(
      ['body', 'category', 'createdAt', 'id', 'link', 'readAt', 'severity', 'title', 'type'].sort(),
    );
    const security = await f.http.get(`${f.base}/notifications?category=security`).set(f.as(viewer.token)).expect(200);
    expect(security.body.items.map((n: { title: string }) => n.title)).toEqual(['Note 2']);

    await f.http.get(`${f.base}/notifications/unread-count`).set(f.as(viewer.token)).expect(200, { count: 3 });
    const id = page.body.items[0].id;
    const read = await f.http.post(`${f.base}/notifications/${id}/read`).set(f.as(viewer.token)).expect(200);
    expect(read.body.readAt).toBeTruthy();
    const unread = await f.http.get(`${f.base}/notifications?unread=true`).set(f.as(viewer.token)).expect(200);
    expect(unread.body.total).toBe(2);
    await f.http.post(`${f.base}/notifications/${id}/unread`).set(f.as(viewer.token)).expect(200)
      .expect(({ body }) => expect(body.readAt).toBeNull());

    // Nobody else can touch my notifications.
    await f.http.post(`${f.base}/notifications/${id}/read`).set(f.as(member.token)).expect(404)
      .expect(({ body }) => expect(body.code).toBe('NOTIFICATION_NOT_FOUND'));

    await f.http.post(`${f.base}/notifications/read-all`).set(f.as(viewer.token)).send({ category: 'system' }).expect(200, { count: 2 });
    await f.http.get(`${f.base}/notifications/unread-count`).set(f.as(viewer.token)).expect(200, { count: 1 });
    await f.http.post(`${f.base}/notifications/read-all`).set(f.as(viewer.token)).send({}).expect(200, { count: 1 });

    await f.http.delete(`${f.base}/notifications/${id}`).set(f.as(viewer.token)).expect(200, { success: true });
    const after = await f.http.get(`${f.base}/notifications`).set(f.as(viewer.token)).expect(200);
    expect(after.body.total).toBe(2);
  });

  it('returns preferences with defaults and channel availability', async () => {
    const res = await f.http.get(`${f.base}/notifications/preferences`).set(f.as(member.token)).expect(200);
    expect(res.body.channels).toEqual([
      { key: 'inApp', name: 'In-app', available: true, reason: null },
      { key: 'email', name: 'Email', available: true, reason: null },
      expect.objectContaining({ key: 'sms', available: false, reason: expect.stringContaining('phone number') }),
      expect.objectContaining({ key: 'push', available: false }),
      expect.objectContaining({ key: 'whatsapp', available: false, reason: expect.stringContaining('not configured') }),
    ]);
    expect(res.body.categories.map((c: { key: string }) => c.key)).toEqual(['security', 'team', 'developer', 'integrations', 'billing', 'system']);
    expect(res.body.categories[0].channels).toEqual({ inApp: true, email: true, sms: false, push: false, whatsapp: false });
  });

  it('updates preferences, rejecting unavailable channels, and fans out over SMS once possible', async () => {
    await f.http
      .put(`${f.base}/notifications/preferences`)
      .set(f.as(member.token))
      .send({ categories: [{ key: 'team', channels: { sms: true } }] })
      .expect(400)
      .expect(({ body }) => expect(body.code).toBe('NOTIFICATION_CHANNEL_UNAVAILABLE'));

    f.db.tables.user.find((u) => u.id === member.userId)!.phone = '+919876543210';
    const res = await f.http
      .put(`${f.base}/notifications/preferences`)
      .set(f.as(member.token))
      .send({ categories: [{ key: 'team', channels: { sms: true, email: true, inApp: false } }] })
      .expect(200);
    expect(res.body.categories.find((c: { key: string }) => c.key === 'team').channels).toEqual({
      inApp: false, email: true, sms: true, push: false, whatsapp: false,
    });

    await publishAs('user.role_changed', { userId: member.userId, email: member.email, roleName: 'Viewer' }, { id: admin.userId, label: admin.email });
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(String(url)).toBe(`https://api.twilio.com/2010-04-01/Accounts/${process.env.TWILIO_ACCOUNT_SID}/Messages.json`);
    const form = new URLSearchParams(String(init!.body));
    expect(form.get('To')).toBe('+919876543210');
    expect(form.get('From')).toBe('+15005550006');
    const note = f.db.tables.notification.filter((n) => n.type === 'user.role_changed' && n.userId === member.userId).at(-1)!;
    expect(note.deliveries.map((d: { channel: string; status: string }) => [d.channel, d.status])).toEqual([
      ['email', 'sent'],
      ['sms', 'sent'],
    ]);
    // In-app turned off: recorded but not shown in the notification center.
    expect(note.archivedAt).toBeTruthy();
    const list = await f.http.get(`${f.base}/notifications`).set(f.as(member.token)).expect(200);
    expect(list.body.items.some((n: { id: string }) => n.id === note.id)).toBe(false);

    const audit = f.db.tables.auditLog.find((a) => a.entityType === 'NotificationPreference' && a.entityId === member.userId);
    expect(audit).toMatchObject({ action: 'UPDATE', module: 'notifications', actorUserId: member.userId });
  });

  it('sends announcements to everyone or to selected roles (notification:manage)', async () => {
    await f.http.post(`${f.base}/notifications/announcements`).set(f.as(member.token)).send({ title: 'Hello' }).expect(403);
    await f.http.post(`${f.base}/notifications/announcements`).set(f.as(admin.token)).send({ title: 'Hi', link: 'https://evil.example' }).expect(400);
    const all = await f.http
      .post(`${f.base}/notifications/announcements`)
      .set(f.as(admin.token))
      .send({ title: 'Maintenance on Sunday', body: 'The platform is read-only 02:00–03:00 UTC.', severity: 'WARNING' })
      .expect(200);
    expect(all.body.recipients).toBe(4);
    const managers = await f.http
      .post(`${f.base}/notifications/announcements`)
      .set(f.as(admin.token))
      .send({ title: 'Admins only', roles: ['OWNER', 'ADMIN'] })
      .expect(200);
    expect(managers.body.recipients).toBe(2);
    await f.flush();
    const activity = f.db.tables.activityLog.filter((a) => a.action === 'notification.announcement').map((a) => a.description);
    expect(activity).toEqual(expect.arrayContaining(['sent the announcement "Maintenance on Sunday" to 4 members']));
    const viewerList = await f.http.get(`${f.base}/notifications?search=maintenance`).set(f.as(viewer.token)).expect(200);
    expect(viewerList.body.items[0]).toMatchObject({ title: 'Maintenance on Sunday', severity: 'WARNING', category: 'system' });
  });

  it('requires a member of the organization', async () => {
    const outsider = await f.signUp('outsider@example.com');
    await f.http.get(`${f.base}/notifications`).set(f.as(outsider.token)).expect(403);
  });
});
