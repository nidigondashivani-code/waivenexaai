import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { generateApiKey } from '#app/utils/api-keys/api-key-format.js';
import { DashboardService } from '#app/services/dashboard/dashboard.service.js';
import { UsageService } from '#app/services/billing/usage.service.js';
import { DEFAULT_SECURITY, securityScore } from '#app/utils/dashboard/security-score.js';

/** Dashboard overview: real aggregates, permission-filtered sections, caching and system health. */
describe('Dashboard overview (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let viewer: Awaited<ReturnType<FoundationApp['member']>>;
  let manager: Awaited<ReturnType<FoundationApp['member']>>;
  let url = '';

  const today = () => {
    const d = new Date();
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };

  beforeAll(async () => {
    f = await createFoundationApp();
    url = `${f.base}/dashboard/overview`;
    viewer = await f.member('viewer@example.com', 'MEMBER');
    manager = await f.member('manager@example.com', 'ADMIN');
    const org = f.orgId;
    await f.db.membership.create({ data: { userId: (await f.signUp('invitee@example.com')).userId, organizationId: org, role: 'MEMBER', status: 'INVITED' } });
    await f.db.user.update({ where: { id: f.owner.userId }, data: { mfaEnabledAt: new Date() } });
    await f.http.post(`${f.base}/departments`).set(f.as(f.owner.token)).send({ name: 'Sales' }).expect(201);
    await f.db.team.create({ data: { organizationId: org, name: 'Closers' } });
    await f.db.role.create({ data: { organizationId: org, key: 'auditor', name: 'Auditor', permissions: ['audit:read'] } });
    await f.db.workspace.create({ data: { organizationId: org, name: 'Old', slug: 'old', status: 'ARCHIVED' } });
    await f.db.organizationBranding.create({ data: { organizationId: org, logoUrl: 'https://cdn.example.com/logo.png' } });
    await f.db.storedFile.create({ data: { organizationId: org, name: 'a.pdf', mimeType: 'application/pdf', size: 1000, storageKey: 'a', checksum: 'x' } });
    await f.db.storedFile.create({ data: { organizationId: org, name: 'b.png', mimeType: 'image/png', size: 500, storageKey: 'b', checksum: 'x' } });
    await f.db.storedFile.create({ data: { organizationId: org, name: 'gone', mimeType: 'image/png', size: 99999, storageKey: 'c', checksum: 'x', deletedAt: new Date() } });
    const k = generateApiKey();
    const key = await f.db.apiKey.create({ data: { organizationId: org, name: 'CI', prefix: k.prefix, keyHash: k.hash } });
    const k2 = generateApiKey();
    await f.db.apiKey.create({ data: { organizationId: org, name: 'Old', prefix: k2.prefix, keyHash: k2.hash, revokedAt: new Date() } });
    await f.db.apiKeyUsage.create({ data: { apiKeyId: key.id, date: today(), count: 40, errors: 2 } });
    await f.db.apiKeyUsage.create({ data: { apiKeyId: key.id, date: new Date(today().getTime() - 3 * 86_400_000), count: 10, errors: 0 } });
    await f.db.apiKeyUsage.create({ data: { apiKeyId: key.id, date: new Date(today().getTime() - 20 * 86_400_000), count: 999, errors: 0 } });
    const hook = await f.db.webhook.create({ data: { organizationId: org, url: 'https://x.example.com', secretEnc: 'e', secretPrefix: 'p' } });
    await f.db.webhook.create({ data: { organizationId: org, url: 'https://y.example.com', secretEnc: 'e', secretPrefix: 'p', status: 'PAUSED' } });
    const delivery = (status: string, createdAt?: Date) =>
      f.db.webhookDelivery.create({ data: { webhookId: hook.id, organizationId: org, eventId: hook.id, event: 'user.invited', payload: {}, status, ...(createdAt ? { createdAt } : {}) } });
    await delivery('SUCCEEDED');
    await delivery('SUCCEEDED');
    await delivery('SUCCEEDED');
    await delivery('FAILED');
    await delivery('RETRYING');
    await delivery('FAILED', new Date(Date.now() - 10 * 86_400_000));
    await f.db.integration.create({ data: { organizationId: org, provider: 'slack', status: 'CONNECTED' } });
    await f.db.integration.create({ data: { organizationId: org, provider: 'hubspot', status: 'ERROR' } });
    const usage = f.app.get(UsageService);
    await usage.increment(org, 'ai_credits', 1200);
    await usage.increment(org, 'voice_minutes', 37);
    await f.flush();
  });

  afterAll(async () => {
    await f?.close();
  });

  it('returns every section to the owner, from real data', async () => {
    const { body } = await f.http.get(url).set(f.as(f.owner.token)).expect(200);
    expect(body.organization).toMatchObject({ id: f.orgId, name: 'Acme Corp', logoUrl: 'https://cdn.example.com/logo.png', planKey: 'free', planName: 'Free Trial' });
    expect(body.workspaces).toMatchObject({ archived: 1 });
    expect(body.workspaces.total).toBe(body.workspaces.active + 1);
    expect(body.subscription).toMatchObject({ planKey: 'free', status: 'TRIALING', source: 'subscription', renewsAt: null });
    expect(new Date(body.subscription.trialEndsAt).getTime()).toBeGreaterThan(Date.now());
    expect(body.storage).toEqual({ usedBytes: 1500, fileCount: 2, quotaBytes: 1024 ** 3 });
    expect(body.people).toEqual({ active: 3, invited: 1, deactivated: 0, seatLimit: 1 });
    expect(body.departments).toEqual({ total: 1 });
    expect(body.teams).toEqual({ total: 1 });
    expect(body.roles).toEqual({ custom: 1 });
    expect(body.apiUsage.last14Days).toHaveLength(14);
    expect(body.apiUsage.last14Days.at(-1)).toEqual({ date: today().toISOString().slice(0, 10), count: 40, errors: 2 });
    expect(body.apiUsage.last14Days.reduce((t: number, d: { count: number }) => t + d.count, 0)).toBe(50);
    expect(body.apiUsage.activeKeys).toBe(1);
    expect(body.webhooks).toEqual({
      endpoints: 2,
      activeEndpoints: 1,
      last7Days: { SUCCEEDED: 3, FAILED: 1, RETRYING: 1, PENDING: 0, total: 5 },
      successRate: 75,
    });
    expect(body.integrations).toEqual({ connected: 1, errored: 1, total: 2 });
    expect(body.usage).toMatchObject({
      aiCredits: 1200,
      voiceMinutes: 37,
      whatsappMessages: 0,
      apiCalls: 0,
      limits: { aiCredits: 1000, voiceMinutes: 50, whatsappMessages: 0, apiCalls: 10000 },
    });
    expect(body.security.mfaAdoption).toEqual({ enabled: 1, total: 3 });
    expect(body.security.score).toBeGreaterThan(0);
    expect(body.security.checks.reduce((t: number, c: { weight: number }) => t + c.weight, 0)).toBe(100);
    expect(body.recentActivity.length).toBeGreaterThan(0);
    expect(body.recentActivity.length).toBeLessThanOrEqual(10);
    expect(body.recentActivity.map((a: { action: string }) => a.action)).toContain('department.created');
    expect(body.system).toMatchObject({ database: { status: 'up' }, redis: 'disabled' });
    expect(body.system.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(typeof body.system.version).toBe('string');
  });

  it('reflects a subscription when one exists (after the cache is dropped)', async () => {
    const end = new Date(Date.now() + 20 * 86_400_000);
    // Every organization starts on the free trial; this one moved to a paid plan.
    await f.db.subscription.update({ where: { organizationId: f.orgId }, data: { planKey: 'professional', status: 'ACTIVE', currentPeriodStart: new Date(), currentPeriodEnd: end, seats: 10 } });
    const cached = await f.http.get(url).set(f.as(f.owner.token)).expect(200);
    expect(cached.body.subscription.planKey).toBe('free'); // 30 s cache
    await f.app.get(DashboardService).invalidate(f.orgId);
    const { body } = await f.http.get(url).set(f.as(f.owner.token)).expect(200);
    expect(body.organization.planKey).toBe('professional');
    expect(body.storage.quotaBytes).toBe(100 * 1024 ** 3);
    expect(body.subscription).toMatchObject({ planKey: 'professional', planName: 'Professional', status: 'ACTIVE', source: 'subscription', seats: 10, renewsAt: end.toISOString() });
  });

  it('hides the sections an employee cannot read', async () => {
    const { body } = await f.http.get(url).set(f.as(viewer.token)).expect(200);
    expect(Object.keys(body).sort()).toEqual(
      // Employees have no directory, storage or integration permissions: only the organization shell.
      ['generatedAt', 'organization'].sort(),
    );
  });

  it('shows admins the activity, API, billing and security sections', async () => {
    const { body } = await f.http.get(url).set(f.as(manager.token)).expect(200);
    expect(body).toHaveProperty('recentActivity');
    expect(body).toHaveProperty('apiUsage');
    expect(body).toHaveProperty('webhooks');
    expect(body).toHaveProperty('usage');
    expect(body).toHaveProperty('integrations');
    expect(body).toHaveProperty('subscription');
    expect(body).toHaveProperty('security');
  });

  it('requires a member of the organization', async () => {
    await f.http.get(url).expect(401);
    const outsider = await f.signUp('outsider@example.com');
    await f.http.get(url).set(f.as(outsider.token)).expect(403);
  });

  it('scores security posture from policies', () => {
    const base = { ...DEFAULT_SECURITY, blockedIpCount: 0, mfaEnabled: 0, activeMembers: 4 };
    // Defaults: length 12 (10) + 3 complexity classes (10) = 20
    expect(securityScore(base)).toMatchObject({ score: 20, grade: 'F' });
    expect(securityScore({ ...base, mfaEnabled: 2 }).score).toBe(30);
    const strong = securityScore({
      ...base,
      require2fa: true,
      sessionTimeoutMinutes: 30,
      ipAllowlist: ['10.0.0.0/8'],
      allowedDomains: ['acme.com'],
      ssoEnabled: true,
    });
    expect(strong).toMatchObject({ score: 100, grade: 'A' });
    expect(strong.checks.every((c) => c.passed)).toBe(true);
    expect(securityScore({ ...base, passwordMinLength: 6 }).checks.find((c) => c.key === 'password_length')).toMatchObject({ earned: 5, passed: false });
  });
});
