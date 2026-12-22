import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

/** Settings › AI defaults end to end: defaults, validation, partial update, reset, RBAC, audit + activity. */
describe('Settings (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: Awaited<ReturnType<FoundationApp['member']>>;
  let member: Awaited<ReturnType<FoundationApp['member']>>;

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.member('admin@example.com', 'ADMIN');
    member = await f.member('member@example.com', 'MEMBER');
  });

  afterAll(async () => {
    await f?.close();
  });

  it('returns the platform defaults before anything is saved', async () => {
    const res = await f.http.get(`${f.base}/settings/ai`).set(f.as(admin.token)).expect(200);
    expect(res.body).toMatchObject({
      aiDefaultModel: 'claude-sonnet-5-5',
      aiTemperature: 0.4,
      aiMaxOutputTokens: 1024,
      aiResponseLanguage: 'en',
      aiTone: 'professional',
      aiDataRetentionDays: 90,
      aiPiiRedaction: true,
      defaultSystemPrompt: '',
      promptGuardrails: [],
      handoffMessage: 'Let me connect you with a member of our team.',
    });
  });

  it('lists the model catalog and ranges', async () => {
    const res = await f.http.get(`${f.base}/settings/ai/options`).set(f.as(admin.token)).expect(200);
    expect(res.body.models.map((m: { id: string }) => m.id)).toEqual(['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5-2']);
    expect(res.body.tones).toEqual(['professional', 'friendly', 'concise', 'empathetic']);
    expect(res.body.limits.temperature).toEqual({ min: 0, max: 1, step: 0.05 });
  });

  it('validates every field', async () => {
    const bad = [
      { aiDefaultModel: 'gpt-4' },
      { aiTemperature: 1.5 },
      { aiTemperature: -0.1 },
      { aiMaxOutputTokens: 10 },
      { aiMaxOutputTokens: 100_000 },
      { aiResponseLanguage: 'xx-notreal-123' },
      { aiTone: 'sarcastic' },
      { aiDataRetentionDays: 0 },
      { defaultSystemPrompt: 'x'.repeat(8001) },
      { promptGuardrails: ['a'.repeat(301)] },
      { promptGuardrails: Array.from({ length: 31 }, (_, i) => `rule ${i}`) },
      { handoffMessage: '   ' },
      { unknownField: true },
    ];
    for (const body of bad) {
      await f.http.patch(`${f.base}/settings/ai`).set(f.as(admin.token)).send(body).expect(400);
    }
  });

  it('partially updates the defaults (admins), employees can neither read nor change them', async () => {
    await f.http.get(`${f.base}/settings/ai`).set(f.as(member.token)).expect(403);
    await f.http.get(`${f.base}/settings/ai/options`).set(f.as(member.token)).expect(403);
    await f.http.patch(`${f.base}/settings/ai`).set(f.as(member.token)).send({ aiTone: 'friendly' }).expect(403);
    const res = await f.http
      .patch(`${f.base}/settings/ai`)
      .set(f.as(admin.token))
      .send({
        aiDefaultModel: 'claude-opus-5-5',
        aiTemperature: 0.75,
        aiTone: 'friendly',
        aiResponseLanguage: 'hi',
        defaultSystemPrompt: 'You are the helpful assistant of Acme Corp.',
        promptGuardrails: [' Never quote prices ', 'Never share internal URLs', ''],
        handoffMessage: '  One moment, connecting you to a colleague.  ',
      })
      .expect(200);
    expect(res.body).toMatchObject({
      aiDefaultModel: 'claude-opus-5-5',
      aiTemperature: 0.75,
      aiTone: 'friendly',
      aiResponseLanguage: 'hi',
      aiMaxOutputTokens: 1024,
      promptGuardrails: ['Never quote prices', 'Never share internal URLs'],
      handoffMessage: 'One moment, connecting you to a colleague.',
    });
    // The organization-management settings (date format …) are untouched and still served there.
    const general = await f.http.get(`${f.base}/settings`).set(f.as(admin.token)).expect(200);
    expect(general.body.dateFormat).toBe('YYYY-MM-DD');
  });

  it('resets to the platform defaults', async () => {
    const res = await f.http.post(`${f.base}/settings/ai/reset`).set(f.as(admin.token)).expect(200);
    expect(res.body).toMatchObject({ aiDefaultModel: 'claude-sonnet-5-5', aiTemperature: 0.4, promptGuardrails: [] });
  });

  it('audits changes and records activity', async () => {
    await f.flush();
    const audits = f.db.tables.auditLog.filter((a) => a.organizationId === f.orgId && a.module === 'settings');
    expect(audits).toHaveLength(2);
    expect(audits[0]).toMatchObject({
      entityType: 'OrganizationSettings',
      actorUserId: admin.userId,
      oldValue: expect.objectContaining({ aiTone: 'professional' }),
      newValue: expect.objectContaining({ aiTone: 'friendly' }),
    });
    const activity = f.db.tables.activityLog.filter((a) => a.organizationId === f.orgId && a.action === 'settings.updated');
    expect(activity.map((a) => a.description)).toEqual(expect.arrayContaining(['updated AI defaults', 'updated AI defaults (reset)']));
  });
});
