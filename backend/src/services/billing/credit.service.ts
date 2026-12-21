import { Logger } from '#app/logs/logger.js';
import { HttpException, NotFoundException } from '#app/utils/http-exceptions.js';
import { paginated } from '#app/dto/common/pagination.js';
import { PLANS, getPlan, planLimits } from '#app/constants/billing/plans.js';
import { CREDIT_FEATURES, CREDIT_FEATURE_KEYS, creditCost, type CreditFeature, type CreditKind } from '#app/constants/billing/credits.js';
import type { DbClient } from '#app/prisma/unit-of-work.js';
import type { DomainEventsService } from '#app/events/domain-events.service.js';
import type { CreditsRepository, CreditWallet, SubscriptionPlan, TransactionFilter } from '#app/repositories/billing/credits.repository.js';
import type { UsageService } from './usage.service.js';

export type UsageRange = 'daily' | 'weekly' | 'monthly';

export interface ChargeInput {
  organizationId: string;
  /** Who used the feature (null for API keys and background work) */
  userId: string | null;
  feature: CreditFeature;
  /** Characters for speech; 1 for everything else */
  units?: number;
  metadata?: Record<string, unknown>;
  /** Skip the activity-log entry (e.g. each spoken sentence of an agent reply that is already logged) */
  silent?: boolean;
}

const DAY = 86_400_000;
const addMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()));
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
/** Monday of the week containing `d`, as YYYY-MM-DD (UTC). */
const weekKey = (d: Date) => dayKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7))));

export function remainingCredits(w: Pick<CreditWallet, 'allocatedCredits' | 'purchasedCredits' | 'usedCredits'>): number {
  return Math.max(0, w.allocatedCredits + w.purchasedCredits - w.usedCredits);
}

function planView(p: SubscriptionPlan) {
  return {
    id: p.id,
    key: p.key,
    name: p.name,
    description: p.description ?? null,
    monthlyCredits: p.monthlyCredits,
    aiRequests: p.aiRequests,
    voiceMinutes: p.voiceMinutes,
    storageGb: p.storageGb,
    userLimit: p.teamLimit ?? null,
    features: p.features,
    sortOrder: p.sortOrder,
    active: p.active,
    updatedAt: p.updatedAt,
  };
}
export type PlanView = ReturnType<typeof planView>;

/**
 * Credits: every organization has one wallet, filled each month with its plan's credits. AI features
 * check the balance before they run (`assertAvailable`) and record what they used afterwards (`charge`),
 * which writes one transaction per action. Unused plan credits lapse at the end of the period;
 * purchased credits carry over.
 */
export class CreditService {
  private readonly logger = new Logger('Credits');
  private plansReady: Promise<void> | null = null;

  constructor(
    private readonly repo: CreditsRepository,
    private readonly usage: UsageService,
    private readonly events: DomainEventsService,
    /** Billing provider recorded on a new subscription ("manual", "stripe", "razorpay") */
    private readonly providerName: () => string = () => 'manual',
  ) {}

  /** Follows plan changes made in billing: the wallet's allocation becomes the new plan's. */
  start(): void {
    this.events.subscribe('credits', async (event) => {
      const planKey = (event.data as { planKey?: unknown }).planKey;
      if (event.type === 'billing.subscription_updated' && event.organizationId && typeof planKey === 'string') {
        await this.applyPlan(event.organizationId, planKey);
      }
    });
  }

  // ── Plan catalog ────────────────────────────────────────────────────────

  /** Makes sure every plan of the code catalog has its database row (once per process). */
  ensurePlans(): Promise<void> {
    this.plansReady ??= (async () => {
      for (const p of PLANS) {
        await this.repo.ensurePlan({
          key: p.id,
          name: p.name,
          description: p.description,
          monthlyCredits: p.limits.aiCredits ?? 0,
          aiRequests: p.limits.apiCalls ?? 0,
          voiceMinutes: p.limits.voiceMinutes ?? 0,
          storageGb: p.limits.storageGb ?? 0,
          teamLimit: p.limits.seats,
          features: p.features,
          sortOrder: p.rank,
        });
      }
    })().catch((err) => {
      this.plansReady = null;
      throw err;
    });
    return this.plansReady;
  }

  async plans(): Promise<PlanView[]> {
    await this.ensurePlans();
    return (await this.repo.plans()).map(planView);
  }

  async updatePlan(key: string, patch: Partial<Pick<SubscriptionPlan, 'name' | 'description' | 'monthlyCredits' | 'aiRequests' | 'voiceMinutes' | 'storageGb' | 'teamLimit' | 'features' | 'active'>>): Promise<PlanView> {
    await this.ensurePlans();
    if (!(await this.repo.planByKey(key))) throw new NotFoundException({ message: 'Subscription plan not found', code: 'PLAN_NOT_FOUND' });
    return planView(await this.repo.updatePlan(key, patch));
  }

  /** Monthly credits of a plan: the database row (platform administrators can change it), else the code catalog. */
  private async monthlyCredits(planKey: string, db?: DbClient): Promise<{ credits: number; planId: string | null }> {
    const plan = await this.repo.planByKey(planKey, db);
    return plan ? { credits: plan.monthlyCredits, planId: plan.id } : { credits: planLimits(planKey).aiCredits ?? 0, planId: null };
  }

  // ── Provisioning ────────────────────────────────────────────────────────

  /**
   * Gives a new organization its Free subscription and its wallet with the plan's credits. Runs inside
   * the transaction that creates the organization; call `ensurePlans()` before opening it.
   */
  async provision(organizationId: string, db?: DbClient): Promise<void> {
    const free = getPlan('free')!;
    const now = new Date();
    const { credits, planId } = await this.monthlyCredits(free.id, db);
    const sub = await this.repo.createSubscription(
      {
        organizationId,
        planKey: free.id,
        planId,
        status: 'ACTIVE',
        billingCycle: 'MONTHLY',
        seats: free.limits.seats ?? 1,
        currentPeriodStart: now,
        currentPeriodEnd: addMonth(now),
        provider: this.providerName(),
      },
      db,
    );
    await this.openWallet(organizationId, credits, sub.currentPeriodStart, sub.currentPeriodEnd, free.id, db);
  }

  private async openWallet(organizationId: string, credits: number, periodStart: Date, expiresAt: Date, planKey: string, db?: DbClient): Promise<CreditWallet> {
    const wallet = await this.repo.createWallet({ organizationId, allocatedCredits: credits, periodStart, expiresAt }, db);
    await this.repo.addTransaction(
      { organizationId, walletId: wallet.id, userId: null, amount: credits, feature: 'plan', kind: 'ALLOCATION' satisfies CreditKind, metadata: { planKey, periodStart, periodEnd: expiresAt } },
      db,
    );
    return wallet;
  }

  /** Called by sign-up flows after the organization exists: makes sure it has a wallet (never a second one). */
  async initializeOrganization(organizationId: string, _requestedPlanKey?: string): Promise<void> {
    await this.current(organizationId);
  }

  /**
   * The wallet for the current period. Organizations created before wallets existed get one on first
   * use, and a wallet whose period ended is rolled forward here: unused plan credits lapse, purchased
   * credits carry over, and the plan's credits are allocated again.
   */
  private async current(organizationId: string): Promise<CreditWallet> {
    let wallet = await this.repo.wallet(organizationId);
    if (!wallet) {
      await this.ensurePlans();
      const sub = await this.repo.subscription(organizationId);
      const planKey = sub?.planKey ?? 'free';
      const { credits, planId } = await this.monthlyCredits(planKey);
      if (sub && planId) await this.repo.linkPlan(organizationId, planId);
      const start = sub?.currentPeriodStart ?? new Date();
      try {
        wallet = await this.openWallet(organizationId, credits, start, addMonth(start), planKey);
      } catch {
        // Two first requests raced: the other one opened it.
        wallet = await this.repo.wallet(organizationId);
        if (!wallet) throw new NotFoundException({ message: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' });
      }
    }
    for (let i = 0; i < 36 && wallet.expiresAt && wallet.expiresAt.getTime() <= Date.now(); i++) wallet = await this.rollover(wallet);
    return wallet;
  }

  private async rollover(wallet: CreditWallet): Promise<CreditWallet> {
    const sub = await this.repo.subscription(wallet.organizationId);
    const planKey = sub?.planKey ?? 'free';
    const { credits } = await this.monthlyCredits(planKey);
    const lapsed = Math.max(0, wallet.allocatedCredits - wallet.usedCredits);
    const purchasedLeft = Math.max(0, wallet.purchasedCredits - Math.max(0, wallet.usedCredits - wallet.allocatedCredits));
    const periodStart = wallet.expiresAt!;
    const expiresAt = addMonth(periodStart);
    const won = await this.repo.updateWalletIfUnchanged(wallet, {
      allocatedCredits: credits,
      purchasedCredits: purchasedLeft,
      usedCredits: 0,
      expiredCredits: wallet.expiredCredits + lapsed,
      periodStart,
      expiresAt,
    });
    if (won) {
      if (lapsed > 0) {
        await this.repo.addTransaction({ organizationId: wallet.organizationId, walletId: wallet.id, userId: null, amount: lapsed, feature: 'plan', kind: 'EXPIRY' satisfies CreditKind, metadata: { periodEnd: periodStart } });
      }
      await this.repo.addTransaction({ organizationId: wallet.organizationId, walletId: wallet.id, userId: null, amount: credits, feature: 'plan', kind: 'ALLOCATION' satisfies CreditKind, metadata: { planKey, periodStart, periodEnd: expiresAt } });
    }
    return (await this.repo.wallet(wallet.organizationId))!;
  }

  /** After a plan change: this period's allocation becomes the new plan's (what was used stays used). */
  async applyPlan(organizationId: string, planKey: string): Promise<void> {
    await this.ensurePlans();
    const { credits, planId } = await this.monthlyCredits(planKey);
    if (planId) await this.repo.linkPlan(organizationId, planId);
    for (let attempt = 0; attempt < 3; attempt++) {
      const wallet = await this.current(organizationId);
      if (wallet.allocatedCredits === credits) return;
      if (await this.repo.updateWalletIfUnchanged(wallet, { allocatedCredits: credits })) {
        await this.repo.addTransaction({
          organizationId, walletId: wallet.id, userId: null, amount: credits - wallet.allocatedCredits, feature: 'plan', kind: 'ADJUSTMENT' satisfies CreditKind,
          metadata: { planKey, previousAllocation: wallet.allocatedCredits },
        });
        return;
      }
    }
  }

  // ── Balance ─────────────────────────────────────────────────────────────

  async wallet(organizationId: string) {
    const w = await this.current(organizationId);
    const sub = await this.repo.subscription(organizationId);
    const planKey = sub?.planKey ?? 'free';
    const total = w.allocatedCredits + w.purchasedCredits;
    const remaining = remainingCredits(w);
    return {
      organizationId,
      planKey,
      planName: getPlan(planKey)?.name ?? planKey,
      allocatedCredits: w.allocatedCredits,
      purchasedCredits: w.purchasedCredits,
      usedCredits: w.usedCredits,
      remainingCredits: remaining,
      expiredCredits: w.expiredCredits,
      percentUsed: total > 0 ? Math.min(100, Math.round((w.usedCredits / total) * 100)) : 0,
      lowBalance: total > 0 && remaining <= total * 0.1,
      periodStart: w.periodStart,
      periodEnd: w.expiresAt,
      costs: CREDIT_FEATURE_KEYS.map((key) => ({ feature: key, ...CREDIT_FEATURES[key] })),
    };
  }

  /** 402 INSUFFICIENT_CREDITS when the organization cannot pay for one use of the feature. */
  async assertAvailable(organizationId: string, feature: CreditFeature, units = 1): Promise<void> {
    const required = creditCost(feature, units);
    const remaining = remainingCredits(await this.current(organizationId));
    if (remaining < required) {
      throw new HttpException(
        {
          message: 'Your organization has used all of its AI credits for this period. Upgrade the plan or wait for the next period.',
          code: 'INSUFFICIENT_CREDITS',
          details: { feature, required, remaining },
        },
        402,
      );
    }
  }

  /**
   * Records one AI action: takes its cost from the wallet and writes the transaction. Called after the
   * action succeeded, so it never throws: a metering failure must not fail the request it describes.
   */
  async charge(input: ChargeInput): Promise<number> {
    const amount = creditCost(input.feature, input.units);
    try {
      for (let attempt = 0; attempt < 5; attempt++) {
        const wallet = await this.current(input.organizationId);
        if (!(await this.repo.updateWalletIfUnchanged(wallet, { usedCredits: wallet.usedCredits + amount }))) continue;
        await this.repo.addTransaction({
          organizationId: input.organizationId,
          walletId: wallet.id,
          userId: input.userId,
          amount,
          feature: input.feature,
          kind: 'USAGE' satisfies CreditKind,
          metadata: { ...(input.metadata ?? {}), units: input.units ?? 1 } as object,
        });
        await this.usage.increment(input.organizationId, 'ai_credits', amount);
        if (!input.silent) {
          this.events.publish('credits.used', input.organizationId, { feature: input.feature, label: CREDIT_FEATURES[input.feature].label, credits: amount, ...(input.metadata ?? {}) });
        }
        return amount;
      }
      this.logger.error(`Could not record ${amount} credit(s) of ${input.feature} for ${input.organizationId}: the wallet kept changing`);
    } catch (err) {
      this.logger.error(`Could not record ${amount} credit(s) of ${input.feature} for ${input.organizationId}: ${(err as Error).message}`);
    }
    return 0;
  }

  /** Extra credits on top of the plan (platform administrators; later: a paid top-up). They do not lapse. */
  async grant(organizationId: string, amount: number, reason: string | null, grantedById: string | null) {
    for (let attempt = 0; attempt < 5; attempt++) {
      const wallet = await this.current(organizationId);
      if (!(await this.repo.updateWalletIfUnchanged(wallet, { purchasedCredits: wallet.purchasedCredits + amount }))) continue;
      await this.repo.addTransaction({ organizationId, walletId: wallet.id, userId: grantedById, amount, feature: 'top_up', kind: 'PURCHASE' satisfies CreditKind, metadata: { reason } });
      this.events.publish('credits.granted', organizationId, { credits: amount, reason }, { target: { type: 'credit_wallet', id: wallet.id } });
      break;
    }
    return this.wallet(organizationId);
  }

  // ── History and usage ───────────────────────────────────────────────────

  async transactions(organizationId: string, filter: TransactionFilter, q: { page: number; pageSize: number }) {
    const [rows, total] = await this.repo.transactionsPage(organizationId, filter, q);
    return paginated(
      rows.map((t) => ({
        id: t.id,
        kind: t.kind,
        feature: t.feature,
        featureLabel: (CREDIT_FEATURES as Record<string, { label: string }>)[t.feature]?.label ?? t.feature,
        credits: t.amount,
        user: t.user ? { id: t.user.id, name: t.user.name, email: t.user.email } : null,
        metadata: t.metadata ?? null,
        createdAt: t.createdAt,
      })),
      total,
      q,
    );
  }

  /**
   * Credits used over time: the last 30 days by day, 12 weeks by week or 12 months by month, with the
   * split by feature. Pass `userId` for one person's usage.
   */
  async usageReport(organizationId: string, range: UsageRange, userId?: string) {
    const now = new Date();
    const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
    const buckets: string[] = [];
    let from: Date;
    let key: (d: Date) => string;
    if (range === 'monthly') {
      for (let i = 11; i >= 0; i--) buckets.push(monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1))));
      from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
      key = monthKey;
    } else if (range === 'weekly') {
      const monday = new Date(`${weekKey(now)}T00:00:00.000Z`).getTime();
      for (let i = 11; i >= 0; i--) buckets.push(dayKey(new Date(monday - i * 7 * DAY)));
      from = new Date(monday - 11 * 7 * DAY);
      key = weekKey;
    } else {
      for (let i = 29; i >= 0; i--) buckets.push(dayKey(new Date(today - i * DAY)));
      from = new Date(today - 29 * DAY);
      key = dayKey;
    }
    const filter = { from, ...(userId ? { userId } : {}) };
    const [rows, byFeature] = await Promise.all([this.repo.usageRows(organizationId, filter), this.repo.usageByFeature(organizationId, filter)]);
    const series = new Map(buckets.map((b) => [b, { period: b, credits: 0, requests: 0 }]));
    for (const r of rows) {
      const bucket = series.get(key(r.createdAt));
      if (bucket) {
        bucket.credits += r.amount;
        bucket.requests += 1;
      }
    }
    const features = byFeature
      .map((f) => ({
        feature: f.feature,
        label: (CREDIT_FEATURES as Record<string, { label: string }>)[f.feature]?.label ?? f.feature,
        credits: f._sum.amount ?? 0,
        requests: f._count._all,
      }))
      .sort((a, b) => b.credits - a.credits);
    return {
      range,
      from,
      to: now,
      totalCredits: features.reduce((t, f) => t + f.credits, 0),
      totalRequests: features.reduce((t, f) => t + f.requests, 0),
      series: [...series.values()],
      byFeature: features,
    };
  }

  /** Credits and AI requests per person since `from` (owner analytics). */
  async usageByUser(organizationId: string, from: Date): Promise<Map<string, { credits: number; requests: number }>> {
    const rows = await this.repo.usageByUser(organizationId, { from });
    return new Map(rows.filter((r) => r.userId).map((r) => [r.userId!, { credits: r._sum.amount ?? 0, requests: r._count._all }]));
  }
}
