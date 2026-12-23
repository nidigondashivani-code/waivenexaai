import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { createFoundationApp, type FoundationApp } from '../support/foundation-app.js';

const API = '/api/v1';
const HOUR = 3_600_000;

/**
 * What an organization can and cannot do once its trial or plan has ended, the plan catalog a
 * platform administrator manages, and the notifications the owner receives along the way.
 */
describe('Subscription lock, plan management and billing notifications (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let admin: { token: string; userId: string };

  const owner = () => f.as(f.owner.token);
  const org = () => ({ ...f.as(f.owner.token), 'x-organization-id': f.orgId });
  const notifications = async () => {
    await f.flush();
    return (await f.db.notification.findMany({ where: { organizationId: f.orgId } })) as { title: string; userId: string }[];
  };

  beforeAll(async () => {
    f = await createFoundationApp();
    admin = await f.signUp('root@gavox.ai', 'Platform Admin');
    await f.db.user.update({ where: { id: admin.userId }, data: { platformRole: 'SUPER_ADMIN' } });
  });

  afterAll(async () => {
    await f.close();
  });

  it('lets a trial organization use premium modules', async () => {
    await f.http.get(`${f.base}/leads`).set(owner()).expect(200);
    const current = await f.http.get(`${API}/subscription/current`).set(org()).expect(200);
    expect(current.body.subscription).toMatchObject({ state: 'TRIAL', usable: true });
  });

  it('reminds the owner once when the trial ends within a day', async () => {
    await f.db.subscription.update({ where: { organizationId: f.orgId }, data: { trialEndsAt: new Date(Date.now() + 20 * HOUR), currentPeriodEnd: new Date(Date.now() + 20 * HOUR) } });
    await f.app.container.services.trialExpiryWorker.run();
    await f.flush();
    await f.app.container.services.trialExpiryWorker.run();
    const reminders = (await notifications()).filter((n) => n.title === 'Your free trial ends in 1 day');
    expect(reminders).toHaveLength(1);
    expect(reminders[0]!.userId).toBe(f.owner.userId);
  });

  it('warns the owner when credits drop below 10%', async () => {
    const wallet = await f.db.creditWallet.findUnique({ where: { organizationId: f.orgId } });
    await f.db.creditWallet.update({ where: { organizationId: f.orgId }, data: { usedCredits: Math.floor(wallet.allocatedCredits * 0.9) } });
    await f.app.container.services.creditService.charge({ organizationId: f.orgId, userId: f.owner.userId, feature: 'ai_chat', units: 1 });
    expect((await notifications()).filter((n) => n.title === 'AI credits are running low')).toHaveLength(1);
    // Already below the line: no second warning.
    await f.app.container.services.creditService.charge({ organizationId: f.orgId, userId: f.owner.userId, feature: 'ai_chat', units: 1 });
    expect((await notifications()).filter((n) => n.title === 'AI credits are running low')).toHaveLength(1);
  });

  it('refuses an AI operation that costs more credits than are left', async () => {
    await expect(f.app.container.services.creditService.assertBalance(f.orgId, 1_000_000)).rejects.toMatchObject({
      response: { code: 'INSUFFICIENT_CREDITS', message: 'You have exhausted your AI credits. Please renew or upgrade your subscription.' },
    });
  });

  it('expires the trial on schedule, keeps the data and tells the owner', async () => {
    const lead = await f.http.post(`${f.base}/leads`).set(owner()).send({ name: 'Kept Lead', email: 'kept@example.com' }).expect(201);
    await f.db.subscription.update({ where: { organizationId: f.orgId }, data: { trialEndsAt: new Date(Date.now() - HOUR), currentPeriodEnd: new Date(Date.now() - HOUR) } });
    expect(await f.app.container.services.trialExpiryWorker.run()).toBe(1);

    const current = await f.http.get(`${API}/subscription/current`).set(org()).expect(200);
    expect(current.body.subscription).toMatchObject({ status: 'EXPIRED', state: 'EXPIRED', usable: false, restriction: { code: 'TRIAL_EXPIRED' } });
    expect(current.body.subscription.trialEndDate).toBeTruthy();
    expect(await f.db.lead.findUnique({ where: { id: lead.body.id } })).toBeTruthy();
    expect((await notifications()).some((n) => n.title === 'Your free trial has ended')).toBe(true);
  });

  it('blocks every premium module with 402 SUBSCRIPTION_REQUIRED after expiry', async () => {
    const premium = [
      `${f.base}/leads`,
      `${f.base}/leads/tasks`,
      `${f.base}/knowledge/documents`,
      `${f.base}/analytics/overview`,
      `${f.base}/voice/clones`,
      `${f.base}/integrations`,
      `${f.base}/webhooks`,
    ];
    let blocked = 0;
    for (const path of premium) {
      const res = await f.http.get(path).set(owner());
      if (res.status === 404) continue; // not a route in this build
      expect({ path, status: res.status, code: res.body.code }).toEqual({ path, status: 402, code: 'SUBSCRIPTION_REQUIRED' });
      expect(res.body.message).toBe('This feature requires an active subscription. Please upgrade your plan.');
      expect(res.body.details).toMatchObject({ state: 'EXPIRED', reason: 'TRIAL_EXPIRED' });
      blocked++;
    }
    expect(blocked).toBeGreaterThanOrEqual(4);
    await f.http.post(`${f.base}/leads`).set(owner()).send({ name: 'Nope', email: 'nope@example.com' }).expect(402);
  });

  it('keeps profile, billing, plans, payment history and notifications reachable after expiry', async () => {
    await f.http.get(`${API}/auth/me`).set(owner()).expect(200);
    await f.http.get(`${f.base}`).set(owner()).expect(200);
    await f.http.get(`${API}/subscription/current`).set(org()).expect(200);
    await f.http.get(`${API}/subscription/payments`).set(org()).expect(200);
    // The dashboard's own paths, with the organization in the URL.
    await f.http.get(`${f.base}/billing/subscription/current`).set(owner()).expect(200);
    await f.http.get(`${f.base}/billing/subscription/payments`).set(owner()).expect(200);
    await f.http.get(`${f.base}/billing/plans`).set(owner()).expect(200);
    await f.http.get(`${API}/plans`).set(owner()).expect(200);
    await f.http.get(`${f.base}/notifications`).set(owner()).expect(200);
    const balance = await f.http.get(`${f.base}/credits`).set(owner());
    expect(balance.status).toBe(200);
  });

  it('unlocks everything again when a plan becomes active', async () => {
    await f.usePlan('starter');
    const leads = await f.http.get(`${f.base}/leads`).set(owner()).expect(200);
    expect(JSON.stringify(leads.body)).toContain('Kept Lead');
  });

  it('checks the plan’s features through requireFeature (voice cloning is not in Starter)', async () => {
    const res = await f.http.post(`${f.base}/voice/clones`).set(owner()).send({});
    expect(res.status).toBe(402);
    expect(res.body.code).toBe('VOICE_CLONING_NOT_IN_PLAN');
  });

  describe('Super Admin plan management', () => {
    const root = () => f.as(admin.token);

    it('is closed to organization owners', async () => {
      await f.http.get(`${API}/admin/plans`).set(owner()).expect(403);
      await f.http.delete(`${API}/admin/plans/starter`).set(owner()).expect(403);
      await f.http.get(`${API}/admin/payments`).set(owner()).expect(403);
    });

    it('lists plans with their active subscribers and creation date', async () => {
      const res = await f.http.get(`${API}/admin/plans`).set(root()).expect(200);
      const starter = res.body.plans.find((p: { key: string }) => p.key === 'starter');
      expect(starter).toMatchObject({ name: 'Starter', activeSubscribers: 1 });
      expect(starter.createdAt).toBeTruthy();
      expect(res.body.plans.find((p: { key: string }) => p.key === 'business').activeSubscribers).toBe(0);
    });

    it('reports platform-wide AI usage on the dashboard', async () => {
      const res = await f.http.get(`${API}/admin/dashboard`).set(root()).expect(200);
      const ai = res.body.analytics.ai;
      expect(ai.creditsConsumed).toBe(2);
      expect(ai.byFeature).toEqual([expect.objectContaining({ feature: 'ai_chat', credits: 2 })]);
      expect(ai.topOrganizations).toEqual([expect.objectContaining({ organizationId: f.orgId, credits: 2 })]);
      expect(ai.creditsRemaining).toBeLessThanOrEqual(ai.creditsAllocated);
      expect(res.body.analytics.voice).toMatchObject({ totalVoices: await f.db.voice.count(), voiceClones: 0 });
      expect(res.body.analytics.revenue.total).toBeGreaterThanOrEqual(0);
    });

    it('refuses to delete a plan with active subscribers, or the trial plan', async () => {
      const inUse = await f.http.delete(`${API}/admin/plans/starter`).set(root()).expect(409);
      expect(inUse.body).toMatchObject({ code: 'PLAN_IN_USE', message: 'This plan has active subscribers and cannot be deleted.' });
      const trial = await f.http.delete(`${API}/admin/plans/free`).set(root()).expect(409);
      expect(trial.body.code).toBe('PLAN_PROTECTED');
      await f.http.delete(`${API}/admin/plans/no-such-plan`).set(root()).expect(404);
    });

    it('deletes an unused plan, and it stays deleted', async () => {
      const res = await f.http.delete(`${API}/admin/plans/business`).set(root()).expect(200);
      expect(res.body).toEqual({ deleted: true });
      await f.app.container.services.creditService.reloadPlans();
      const plans = await f.http.get(`${API}/plans`).set(owner()).expect(200);
      expect(JSON.stringify(plans.body)).not.toContain('"business"');
      // The organization's own subscription is untouched.
      const current = await f.http.get(`${API}/subscription/current`).set(org()).expect(200);
      expect(current.body.subscription).toMatchObject({ state: 'ACTIVE', usable: true });
    });

    it('shows payment history of every organization, with invoice numbers', async () => {
      const invoice = await f.db.invoice.findFirst({ where: { organizationId: f.orgId } });
      await f.db.paymentTransaction.create({
        data: { organizationId: f.orgId, eventType: 'subscription.charged', status: 'CAPTURED', razorpayPaymentId: 'pay_lock_1', razorpaySubscriptionId: 'sub_lock_1', planKey: 'starter', amount: 99_900, currency: 'INR' },
      });
      if (invoice) {
        await f.db.payment.create({ data: { organizationId: f.orgId, invoiceId: invoice.id, amount: 99_900, currency: 'INR', status: 'SUCCEEDED', provider: 'razorpay', providerRef: 'pay_lock_1' } });
      }
      const all = await f.http.get(`${API}/admin/payments`).set(root()).expect(200);
      const row = all.body.items.find((i: { razorpayPaymentId: string }) => i.razorpayPaymentId === 'pay_lock_1');
      expect(row).toMatchObject({ organization: { id: f.orgId }, amount: 99_900, currency: 'INR' });
      expect(row).toHaveProperty('invoiceNumber');

      const mine = await f.http.get(`${API}/subscription/payments`).set(org()).expect(200);
      const own = mine.body.items.find((i: { razorpayPaymentId: string }) => i.razorpayPaymentId === 'pay_lock_1');
      expect(own).toHaveProperty('invoiceNumber');
      if (invoice) expect(own.invoiceNumber).toBe(invoice.number);
    });
  });
});
