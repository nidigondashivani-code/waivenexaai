import { afterAll, beforeAll, describe, expect, it } from '@jest/globals';
import { API, createFoundationApp, type FoundationApp } from '../support/foundation-app.js';
import { STRONG_PASSWORD } from '../support/auth-harness.js';

type Member = Awaited<ReturnType<FoundationApp['member']>>;

/**
 * The CRM (leads, tasks), credits, analytics and the platform administrators' API, end to end:
 * what a new organization is given, who sees which leads, how credits are spent and reported, tenant
 * isolation, and suspension by the platform.
 */
describe('CRM, credits, analytics and platform (e2e, in-memory Prisma)', () => {
  let f: FoundationApp;
  let alice: Member;
  let bob: Member;
  let leadId = '';
  let taskId = '';

  beforeAll(async () => {
    f = await createFoundationApp();
    alice = await f.member('alice@example.com', 'MEMBER');
    bob = await f.member('bob@example.com', 'MEMBER');
  });

  afterAll(async () => {
    await f?.close();
  });

  const credits = () => f.app.container.services.creditService;

  // ── Registration ──────────────────────────────────────────────────────

  it('gives a new organization a Free subscription and a wallet with the plan credits', async () => {
    const sub = await f.db.subscription.findUnique({ where: { organizationId: f.orgId } });
    expect(sub).toMatchObject({ planKey: 'free', status: 'TRIALING' });
    expect(sub.planId).toBeTruthy();

    const res = await f.http.get(`${f.base}/credits`).set(f.as(f.owner.token)).expect(200);
    expect(res.body).toMatchObject({ planKey: 'free', allocatedCredits: 1000, usedCredits: 0, remainingCredits: 1000, purchasedCredits: 0, expiredCredits: 0 });

    const tx = await f.http.get(`${f.base}/credits/transactions`).set(f.as(f.owner.token)).expect(200);
    expect(tx.body.items).toHaveLength(1);
    expect(tx.body.items[0]).toMatchObject({ kind: 'ALLOCATION', feature: 'plan', credits: 1000 });
  });

  it('stores the plan catalog in the database', async () => {
    const res = await f.http.get(`${f.base}/credits/plans`).set(f.as(alice.token)).expect(200);
    expect(res.body.plans.map((p: { key: string }) => p.key)).toEqual(['free', 'starter', 'professional', 'business', 'enterprise']);
    expect(res.body.plans[1]).toMatchObject({ key: 'starter', monthlyCredits: 3000, voiceMinutes: 500, userLimit: 5 });
  });

  // ── Credits ───────────────────────────────────────────────────────────

  it('writes one transaction per AI action and reports usage per person', async () => {
    expect(await credits().charge({ organizationId: f.orgId, userId: alice.userId, feature: 'ai_chat' })).toBe(1);
    expect(await credits().charge({ organizationId: f.orgId, userId: alice.userId, feature: 'voice_generation', units: 1200 })).toBe(3);
    expect(await credits().charge({ organizationId: f.orgId, userId: bob.userId, feature: 'knowledge_search' })).toBe(1);

    const wallet = await f.http.get(`${f.base}/credits`).set(f.as(f.owner.token)).expect(200);
    expect(wallet.body).toMatchObject({ usedCredits: 5, remainingCredits: 995 });

    const usage = await f.http.get(`${f.base}/credits/usage`).query({ range: 'daily' }).set(f.as(f.owner.token)).expect(200);
    expect(usage.body).toMatchObject({ totalCredits: 5, totalRequests: 3 });
    expect(usage.body.series).toHaveLength(30);
    expect(usage.body.series.at(-1)).toMatchObject({ credits: 5, requests: 3 });
    expect(usage.body.byFeature[0]).toMatchObject({ feature: 'voice_generation', credits: 3 });
    for (const range of ['weekly', 'monthly']) {
      const r = await f.http.get(`${f.base}/credits/usage`).query({ range }).set(f.as(f.owner.token)).expect(200);
      expect(r.body.series).toHaveLength(12);
      expect(r.body.series.at(-1).credits).toBe(5);
    }

    // The dashboard's AI-credits meter follows.
    const usageRow = await f.db.usageRecord.findFirst({ where: { organizationId: f.orgId, metric: 'ai_credits' } });
    expect(usageRow.quantity).toBe(5);
  });

  it('shows employees their own usage only', async () => {
    const mine = await f.http.get(`${f.base}/credits/me`).set(f.as(alice.token)).expect(200);
    expect(mine.body).toMatchObject({ totalCredits: 4, totalRequests: 2 });
    const tx = await f.http.get(`${f.base}/credits/me/transactions`).query({ userId: bob.userId }).set(f.as(alice.token)).expect(200);
    expect(tx.body.total).toBe(2);
    expect(tx.body.items.every((t: { user: { id: string } }) => t.user.id === alice.userId)).toBe(true);

    await f.http.get(`${f.base}/credits`).set(f.as(alice.token)).expect(403);
    await f.http.get(`${f.base}/credits/transactions`).set(f.as(alice.token)).expect(403);
    await f.http.get(`${f.base}/credits/usage`).set(f.as(alice.token)).expect(403);
  });

  it('refuses AI actions when the credits are used up, and rolls the period over', async () => {
    const wallet = await f.db.creditWallet.findUnique({ where: { organizationId: f.orgId } });
    await f.db.creditWallet.update({ where: { id: wallet.id }, data: { usedCredits: 1000 } });
    await expect(credits().assertAvailable(f.orgId, 'ai_chat')).rejects.toMatchObject({ status: 402 });

    // The period ended: 0 of the plan credits were left, and a new allocation starts.
    await f.db.creditWallet.update({ where: { id: wallet.id }, data: { usedCredits: 400, expiresAt: new Date(Date.now() - 1000) } });
    const res = await f.http.get(`${f.base}/credits`).set(f.as(f.owner.token)).expect(200);
    expect(res.body).toMatchObject({ allocatedCredits: 0, usedCredits: 0, remainingCredits: 0, expiredCredits: 600 });
    expect(new Date(res.body.periodEnd).getTime()).toBeGreaterThan(Date.now());
    const expiry = await f.http.get(`${f.base}/credits/transactions`).query({ kind: 'EXPIRY' }).set(f.as(f.owner.token)).expect(200);
    expect(expiry.body.items[0]).toMatchObject({ kind: 'EXPIRY', credits: 600 });
    await expect(credits().assertAvailable(f.orgId, 'ai_chat')).rejects.toMatchObject({ status: 402 });
  });

  it('allocates the new plan credits when the plan changes', async () => {
    await f.http.post(`${f.base}/billing/subscription/change`).set(f.as(f.owner.token)).send({ planId: 'starter', billingCycle: 'MONTHLY' }).expect(200);
    await f.flush();
    const res = await f.http.get(`${f.base}/credits`).set(f.as(f.owner.token)).expect(200);
    expect(res.body).toMatchObject({ planKey: 'starter', allocatedCredits: 3000 });
    const sub = await f.db.subscription.findUnique({ where: { organizationId: f.orgId } });
    const starter = await f.db.subscriptionPlan.findUnique({ where: { key: 'starter' } });
    expect(sub.planId).toBe(starter.id);
  });

  // ── Leads ─────────────────────────────────────────────────────────────

  it('creates leads: the owner assigns, employees add leads only when allowed and keep the ones they bring in', async () => {
    const res = await f.http
      .post(`${f.base}/leads`)
      .set(f.as(f.owner.token))
      .send({ name: ' Jordan Buyer ', company: 'Globex', email: 'Jordan@Globex.com', priority: 'HIGH', assignedEmployeeId: alice.userId })
      .expect(201);
    leadId = res.body.id;
    expect(res.body).toMatchObject({ name: 'Jordan Buyer', email: 'jordan@globex.com', status: 'NEW', priority: 'HIGH', closed: false, assignedEmployee: { id: alice.userId } });

    // Creating leads stays with the owner: an employee needs lead:create granted first.
    await f.http.post(`${f.base}/leads`).set(f.as(bob.token)).send({ name: 'Walk-in customer' }).expect(403);
    await f.http.put(`${f.base}/permissions/users/${bob.userId}/overrides`).set(f.as(f.owner.token)).send({ permission: 'lead:create', effect: 'ALLOW' }).expect(200);
    const own = await f.http.post(`${f.base}/leads`).set(f.as(bob.token)).send({ name: 'Walk-in customer' }).expect(201);
    expect(own.body.assignedEmployee).toMatchObject({ id: bob.userId });
    // An employee cannot hand a lead to someone else.
    await f.http.post(`${f.base}/leads`).set(f.as(bob.token)).send({ name: 'Not mine', assignedEmployeeId: alice.userId }).expect(403);
    await f.http.post(`${f.base}/leads`).set(f.as(f.owner.token)).send({ name: 'X' }).expect(400);
    await f.http.post(`${f.base}/leads`).set(f.as(f.owner.token)).send({ name: 'Stranger', assignedEmployeeId: '7b0a3a52-5f7d-4a50-9a43-0d0b0e3f1c11' }).expect(400);
  });

  it('shows employees only their own leads', async () => {
    const all = await f.http.get(`${f.base}/leads`).set(f.as(f.owner.token)).expect(200);
    expect(all.body.total).toBe(2);
    const alices = await f.http.get(`${f.base}/leads`).set(f.as(alice.token)).expect(200);
    expect(alices.body.items.map((l: { name: string }) => l.name)).toEqual(['Jordan Buyer']);
    await f.http.get(`${f.base}/leads/${leadId}`).set(f.as(bob.token)).expect(404);
    await f.http.patch(`${f.base}/leads/${leadId}`).set(f.as(bob.token)).send({ priority: 'LOW' }).expect(404);
    const filtered = await f.http.get(`${f.base}/leads`).query({ assignedTo: bob.userId, search: 'walk' }).set(f.as(f.owner.token)).expect(200);
    expect(filtered.body.total).toBe(1);
  });

  it('updates, reassigns and closes a lead, keeping its timeline', async () => {
    const updated = await f.http.patch(`${f.base}/leads/${leadId}`).set(f.as(alice.token)).send({ status: 'CONTACTED', notes: 'Called, wants a demo' }).expect(200);
    expect(updated.body).toMatchObject({ status: 'CONTACTED', notes: 'Called, wants a demo' });
    await f.http.patch(`${f.base}/leads/${leadId}`).set(f.as(alice.token)).send({ status: 'WON' }).expect(400);
    await f.http.post(`${f.base}/leads/${leadId}/notes`).set(f.as(alice.token)).send({ note: 'Demo booked for Friday' }).expect(201);

    // Only whoever may assign work can move a lead to someone else.
    await f.http.post(`${f.base}/leads/${leadId}/assign`).set(f.as(alice.token)).send({ employeeId: bob.userId }).expect(403);
    const assigned = await f.http.post(`${f.base}/leads/${leadId}/assign`).set(f.as(f.owner.token)).send({ employeeId: bob.userId }).expect(200);
    expect(assigned.body.assignedEmployee).toMatchObject({ id: bob.userId });
    await f.http.get(`${f.base}/leads/${leadId}`).set(f.as(alice.token)).expect(404);

    const closed = await f.http.post(`${f.base}/leads/${leadId}/close`).set(f.as(bob.token)).send({ outcome: 'WON', note: 'Signed' }).expect(200);
    expect(closed.body).toMatchObject({ status: 'WON', closed: true });
    expect(closed.body.closedAt).toBeTruthy();

    const timeline = await f.http.get(`${f.base}/leads/${leadId}/timeline`).query({ order: 'asc' }).set(f.as(f.owner.token)).expect(200);
    expect(timeline.body.items.map((a: { type: string }) => a.type)).toEqual(['CREATED', 'ASSIGNED', 'STATUS_CHANGED', 'UPDATED', 'NOTE', 'ASSIGNED', 'CLOSED']);
    expect(timeline.body.items[4]).toMatchObject({ description: 'Demo booked for Friday', user: { id: alice.userId } });
    const feed = await f.http.get(`${f.base}/leads/${leadId}/activity`).set(f.as(bob.token)).expect(200);
    expect(feed.body.items[0].type).toBe('CLOSED');

    await f.http.delete(`${f.base}/leads/${leadId}`).set(f.as(bob.token)).expect(403);
  });

  it('records lead changes in the activity and audit logs', async () => {
    await f.flush();
    const activity = await f.http.get(`${f.base}/activity`).query({ pageSize: 100 }).set(f.as(f.owner.token)).expect(200);
    const actions = activity.body.items.map((a: { action: string }) => a.action);
    expect(actions).toEqual(expect.arrayContaining(['lead.created', 'lead.assigned', 'lead.status_changed', 'lead.closed', 'credits.used']));
    expect(activity.body.items.find((a: { action: string }) => a.action === 'lead.closed').description).toBe('closed lead "Jordan Buyer" as won');
    const audit = await f.http.get(`${f.base}/audit`).query({ pageSize: 100 }).set(f.as(f.owner.token)).expect(200);
    expect(audit.body.items.filter((a: { entityType: string }) => a.entityType === 'Lead').length).toBeGreaterThanOrEqual(4);
  });

  // ── Tasks ─────────────────────────────────────────────────────────────

  it('lets the owner assign tasks and employees complete their own', async () => {
    const res = await f.http
      .post(`${f.base}/tasks`)
      .set(f.as(f.owner.token))
      .send({ title: 'Send the contract', leadId, assignedEmployeeId: bob.userId, dueAt: new Date(Date.now() - 86_400_000).toISOString() })
      .expect(201);
    taskId = res.body.id;
    expect(res.body).toMatchObject({ status: 'TODO', overdue: true, lead: { id: leadId }, assignedEmployee: { id: bob.userId } });

    await f.http.post(`${f.base}/tasks`).set(f.as(bob.token)).send({ title: 'My own task' }).expect(403);
    await f.http.get(`${f.base}/tasks/${taskId}`).set(f.as(alice.token)).expect(404);
    expect((await f.http.get(`${f.base}/tasks`).set(f.as(alice.token)).expect(200)).body.total).toBe(0);
    expect((await f.http.get(`${f.base}/tasks`).query({ assignedTo: 'me' }).set(f.as(bob.token)).expect(200)).body.total).toBe(1);

    await f.http.patch(`${f.base}/tasks/${taskId}`).set(f.as(bob.token)).send({ title: 'Something else' }).expect(403);
    await f.http.patch(`${f.base}/tasks/${taskId}`).set(f.as(bob.token)).send({ status: 'IN_PROGRESS' }).expect(200);
    const done = await f.http.post(`${f.base}/tasks/${taskId}/complete`).set(f.as(bob.token)).expect(200);
    expect(done.body).toMatchObject({ status: 'DONE', overdue: false });
    expect(done.body.completedAt).toBeTruthy();
    await f.http.delete(`${f.base}/tasks/${taskId}`).set(f.as(bob.token)).expect(403);
  });

  // ── Analytics ─────────────────────────────────────────────────────────

  it('gives the owner organization analytics with employee productivity', async () => {
    const res = await f.http.get(`${f.base}/analytics/overview`).set(f.as(f.owner.token)).expect(200);
    expect(res.body.employees).toMatchObject({ total: 3, active: 3 });
    expect(res.body.leads).toMatchObject({ total: 2, open: 1, closed: 1, won: 1, lost: 0, conversionRate: 100, closedThisMonth: 1 });
    expect(res.body.tasks).toMatchObject({ total: 1, completed: 1, overdue: 0 });
    expect(res.body.ai).toMatchObject({ requests: 3, creditsUsed: 5 });
    expect(res.body.credits).toMatchObject({ allocated: 3000 });
    expect(res.body.subscription).toMatchObject({ planKey: 'starter', status: 'ACTIVE' });
    expect(res.body.usage.series).toHaveLength(30);
    const bobRow = res.body.employeeProductivity.find((p: { user: { id: string } }) => p.user.id === bob.userId);
    expect(bobRow).toMatchObject({ leadsAssigned: 2, leadsWon: 1, tasksAssigned: 1, tasksCompleted: 1, aiRequests: 1, creditsUsed: 1 });
    expect(res.body.employeeProductivity[0].user.id).toBe(bob.userId);
  });

  it('gives employees their own analytics only', async () => {
    await f.http.get(`${f.base}/analytics/overview`).set(f.as(alice.token)).expect(403);
    const res = await f.http.get(`${f.base}/analytics/me`).query({ range: 'weekly' }).set(f.as(alice.token)).expect(200);
    expect(res.body).toMatchObject({ userId: alice.userId, leads: { total: 0 }, tasks: { total: 0 }, ai: { requests: 2, creditsUsed: 4 } });
    expect(res.body.usage.series).toHaveLength(12);
    expect(res.body.employeeProductivity).toBeUndefined();
  });

  // ── Tenant isolation ──────────────────────────────────────────────────

  it('keeps organizations apart', async () => {
    const other = await f.signUp('other-owner@example.com', 'Otto Other');
    const org = await f.http.post(`${API}/organizations`).set(f.as(other.token)).send({ name: 'Other Corp' }).expect(201);
    const otherBase = `${API}/organizations/${org.body.id}`;

    // Their own, empty organization.
    expect((await f.http.get(`${otherBase}/leads`).set(f.as(other.token)).expect(200)).body.total).toBe(0);
    expect((await f.http.get(`${otherBase}/credits`).set(f.as(other.token)).expect(200)).body).toMatchObject({ allocatedCredits: 1000, usedCredits: 0 });
    // A lead id from the first organization does not resolve in theirs.
    await f.http.get(`${otherBase}/leads/${leadId}`).set(f.as(other.token)).expect(404);
    await f.http.post(`${otherBase}/leads/${leadId}/close`).set(f.as(other.token)).send({ outcome: 'LOST' }).expect(404);
    await f.http.post(`${otherBase}/tasks`).set(f.as(other.token)).send({ title: 'Cross-tenant task', leadId }).expect(404);
    // And the first organization is closed to them.
    for (const path of ['leads', 'tasks', 'credits', 'credits/transactions', 'analytics/overview', 'analytics/me']) {
      const res = await f.http.get(`${f.base}/${path}`).set(f.as(other.token)).expect(403);
      expect(res.body.code).toBe('NOT_A_MEMBER');
    }
  });

  // ── Platform administrators ───────────────────────────────────────────

  it('lets only platform administrators into the platform API', async () => {
    const admin = await f.signUp('root@gavox.ai', 'Platform Admin');
    await f.http.get(`${API}/platform/overview`).set(f.as(admin.token)).expect(403);
    await f.http.post(`${API}/platform/auth/login`).send({ email: 'root@gavox.ai', password: STRONG_PASSWORD }).expect(401);

    await f.db.user.update({ where: { id: admin.userId }, data: { platformRole: 'SUPER_ADMIN' } });
    const login = await f.http.post(`${API}/platform/auth/login`).send({ email: 'root@gavox.ai', password: STRONG_PASSWORD }).expect(200);
    expect(login.body.accessToken).toBeTruthy();
    // An organization owner is not a platform administrator.
    const refused = await f.http.post(`${API}/platform/auth/login`).send({ email: 'owner@example.com', password: STRONG_PASSWORD }).expect(401);
    expect(refused.body.code).toBe('INVALID_CREDENTIALS');
    const forbidden = await f.http.get(`${API}/platform/organizations`).set(f.as(f.owner.token)).expect(403);
    expect(forbidden.body.code).toBe('PLATFORM_ADMIN_REQUIRED');
    await f.http.get(`${API}/platform/overview`).expect(401);

    const token = login.body.accessToken as string;
    const overview = await f.http.get(`${API}/platform/overview`).set(f.as(token)).expect(200);
    expect(overview.body.organizations).toMatchObject({ total: 2, active: 2, suspended: 0 });
    expect(overview.body.ai).toMatchObject({ requests: 3, creditsUsed: 5 });
    expect(overview.body.subscriptions.byPlan).toEqual(expect.arrayContaining([expect.objectContaining({ key: 'starter', organizations: 1 })]));

    const list = await f.http.get(`${API}/platform/organizations`).query({ search: 'acme' }).set(f.as(token)).expect(200);
    expect(list.body.items).toHaveLength(1);
    expect(list.body.items[0]).toMatchObject({ id: f.orgId, name: 'Acme Corp', status: 'ACTIVE', members: 3, plan: { key: 'starter' } });
    const detail = await f.http.get(`${API}/platform/organizations/${f.orgId}`).set(f.as(token)).expect(200);
    expect(detail.body.owners[0]).toMatchObject({ email: 'owner@example.com' });

    // Suspend: the organization is closed to its members until it is reactivated.
    await f.http.post(`${API}/platform/organizations/${f.orgId}/suspend`).set(f.as(token)).send({ reason: '' }).expect(400);
    const suspended = await f.http.post(`${API}/platform/organizations/${f.orgId}/suspend`).set(f.as(token)).send({ reason: 'Payment overdue' }).expect(200);
    expect(suspended.body).toMatchObject({ status: 'SUSPENDED', suspendedReason: 'Payment overdue' });
    const closed = await f.http.get(`${f.base}/leads`).set(f.as(f.owner.token)).expect(403);
    expect(closed.body.code).toBe('ORGANIZATION_SUSPENDED');
    await f.http.post(`${API}/platform/organizations/${f.orgId}/suspend`).set(f.as(token)).send({ reason: 'Again' }).expect(409);
    await f.http.post(`${API}/platform/organizations/${f.orgId}/reactivate`).set(f.as(token)).expect(200);
    await f.http.get(`${f.base}/leads`).set(f.as(f.owner.token)).expect(200);

    // Extra credits do not lapse and show in the wallet.
    const granted = await f.http.post(`${API}/platform/organizations/${f.orgId}/credits`).set(f.as(token)).send({ amount: 500, reason: 'Goodwill' }).expect(200);
    expect(granted.body).toMatchObject({ purchasedCredits: 500, remainingCredits: 3500 });

    // Plans live in the database and can be changed.
    const plan = await f.http.patch(`${API}/platform/plans/free`).set(f.as(token)).send({ monthlyCredits: 1500, userLimit: 5 }).expect(200);
    expect(plan.body).toMatchObject({ key: 'free', monthlyCredits: 1500, userLimit: 5 });
    await f.http.patch(`${API}/platform/plans/unknown`).set(f.as(token)).send({ monthlyCredits: 1 }).expect(404);
    expect((await f.http.get(`${API}/platform/plans`).set(f.as(token)).expect(200)).body.plans).toHaveLength(5);

    const settings = await f.http.put(`${API}/platform/settings`).set(f.as(token)).send({ settings: { maintenanceMode: false, supportEmail: 'support@gavox.ai' } }).expect(200);
    expect(settings.body.settings).toEqual({ maintenanceMode: false, supportEmail: 'support@gavox.ai' });
    await f.http.put(`${API}/platform/settings`).set(f.as(token)).send({ settings: { 'Bad Key': 1 } }).expect(400);

    const audit = await f.http.get(`${API}/platform/audit-logs`).query({ module: 'platform' }).set(f.as(token)).expect(200);
    expect(audit.body.items.map((a: { entityType: string }) => a.entityType)).toEqual(expect.arrayContaining(['Organization', 'SubscriptionPlan', 'PlatformSettings']));
  });

  it('answers the same modules in the { success, message, data } format under /api', async () => {
    const base = `/api/organizations/${f.orgId}`;
    const list = await f.http.get(`${base}/leads`).set(f.as(f.owner.token)).expect(200);
    expect(list.body).toMatchObject({ success: true, message: 'Operation successful', data: { total: 2 } });
    const created = await f.http.post(`${base}/leads`).set(f.as(f.owner.token)).send({ name: 'Envelope lead' }).expect(201);
    expect(created.body).toMatchObject({ success: true, message: 'Created successfully', data: { name: 'Envelope lead' } });
    const invalid = await f.http.post(`${base}/leads`).set(f.as(f.owner.token)).send({}).expect(400);
    expect(invalid.body).toMatchObject({ success: false });
    expect(Array.isArray(invalid.body.errors)).toBe(true);
    const wallet = await f.http.get(`${base}/credits`).set(f.as(f.owner.token)).expect(200);
    expect(wallet.body.data.purchasedCredits).toBe(500);
  });
});
