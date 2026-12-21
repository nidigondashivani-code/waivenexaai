import { getPlan } from '#app/constants/billing/plans.js';
import { monthStart } from '#app/services/billing/usage.service.js';
import type { CreditService, UsageRange } from '#app/services/billing/credit.service.js';
import type { AnalyticsRepository } from '#app/repositories/analytics/analytics.repository.js';

const minutes = (seconds: number) => Math.round((seconds / 60) * 10) / 10;
const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0);

function leadTotals(rows: { status: string; _count: { _all: number } }[]) {
  const byStatus = Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  const total = rows.reduce((t, r) => t + r._count._all, 0);
  const won = byStatus.WON ?? 0;
  const lost = byStatus.LOST ?? 0;
  return { total, open: total - won - lost, closed: won + lost, won, lost, conversionRate: percent(won, won + lost), byStatus };
}

function taskTotals(rows: { status: string; _count: { _all: number } }[], overdue: number) {
  const byStatus = Object.fromEntries(rows.map((r) => [r.status, r._count._all]));
  const total = rows.reduce((t, r) => t + r._count._all, 0);
  const completed = byStatus.DONE ?? 0;
  return { total, open: total - completed, completed, overdue, completionRate: percent(completed, total) };
}

/**
 * Analytics: the organization overview for owners (people, leads, AI usage, credits, subscription and
 * how each employee is doing) and a personal view that only ever contains the caller's own numbers.
 */
export class AnalyticsService {
  constructor(
    private readonly repo: AnalyticsRepository,
    private readonly credits: CreditService,
  ) {}

  async overview(organizationId: string, range: UsageRange) {
    const month = monthStart();
    const [members, people, leadRows, leadsClosedThisMonth, taskRows, overdue, wallet, usage, monthUsage, voiceSeconds, sub, leadsByUser, tasksByUser, creditsByUser, voiceByUser] =
      await Promise.all([
        this.repo.membersByStatus(organizationId),
        this.repo.activeMembers(organizationId),
        this.repo.leadsByStatus(organizationId),
        this.repo.leadsClosedSince(organizationId, month),
        this.repo.tasksByStatus(organizationId),
        this.repo.overdueTasks(organizationId),
        this.credits.wallet(organizationId),
        this.credits.usageReport(organizationId, range),
        this.credits.usageReport(organizationId, 'daily'),
        this.repo.voiceSeconds(organizationId, month),
        this.repo.subscription(organizationId),
        this.repo.leadsByAssigneeAndStatus(organizationId),
        this.repo.tasksByAssigneeAndStatus(organizationId),
        this.credits.usageByUser(organizationId, month),
        this.repo.voiceSecondsByUser(organizationId, month),
      ]);

    const memberCount = Object.fromEntries(members.map((m) => [m.status, m._count._all]));
    const thisMonth = monthUsage.series.filter((s) => s.period >= month.toISOString().slice(0, 10));
    const planKey = sub?.planKey ?? 'free';

    const productivity = people.map((p) => {
      const mine = leadsByUser.filter((l) => l.assignedEmployeeId === p.user.id);
      const leads = leadTotals(mine);
      const myTasks = tasksByUser.filter((t) => t.assignedEmployeeId === p.user.id);
      const tasksTotal = myTasks.reduce((t, r) => t + r._count._all, 0);
      const tasksCompleted = myTasks.find((t) => t.status === 'DONE')?._count._all ?? 0;
      const ai = creditsByUser.get(p.user.id) ?? { credits: 0, requests: 0 };
      return {
        user: { id: p.user.id, name: p.user.name, email: p.user.email, avatarUrl: p.user.avatarUrl ?? null },
        role: p.role,
        jobTitle: p.jobTitle ?? null,
        lastLoginAt: p.user.lastLoginAt ?? null,
        leadsAssigned: leads.total,
        leadsOpen: leads.open,
        leadsWon: leads.won,
        leadsLost: leads.lost,
        conversionRate: leads.conversionRate,
        tasksAssigned: tasksTotal,
        tasksCompleted,
        aiRequests: ai.requests,
        creditsUsed: ai.credits,
        voiceMinutes: minutes(voiceByUser.get(p.user.id) ?? 0),
      };
    });

    return {
      generatedAt: new Date(),
      employees: {
        total: (memberCount.ACTIVE ?? 0) + (memberCount.INVITED ?? 0) + (memberCount.DEACTIVATED ?? 0),
        active: memberCount.ACTIVE ?? 0,
        invited: memberCount.INVITED ?? 0,
        deactivated: memberCount.DEACTIVATED ?? 0,
      },
      leads: { ...leadTotals(leadRows), closedThisMonth: leadsClosedThisMonth },
      tasks: taskTotals(taskRows, overdue),
      ai: {
        periodStart: month,
        requests: thisMonth.reduce((t, s) => t + s.requests, 0),
        creditsUsed: thisMonth.reduce((t, s) => t + s.credits, 0),
        voiceMinutes: minutes(voiceSeconds),
        byFeature: usage.byFeature,
      },
      credits: {
        allocated: wallet.allocatedCredits,
        purchased: wallet.purchasedCredits,
        used: wallet.usedCredits,
        remaining: wallet.remainingCredits,
        expired: wallet.expiredCredits,
        percentUsed: wallet.percentUsed,
        periodStart: wallet.periodStart,
        periodEnd: wallet.periodEnd,
      },
      usage: { range: usage.range, series: usage.series },
      subscription: {
        planKey,
        planName: getPlan(planKey)?.name ?? planKey,
        status: sub?.status ?? 'ACTIVE',
        billingCycle: sub?.billingCycle ?? 'MONTHLY',
        renewsAt: sub && !sub.cancelAtPeriodEnd && planKey !== 'free' ? sub.currentPeriodEnd : null,
        cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false,
        currentPeriodEnd: sub?.currentPeriodEnd ?? null,
      },
      employeeProductivity: productivity.sort((a, b) => b.leadsWon - a.leadsWon || b.tasksCompleted - a.tasksCompleted || b.creditsUsed - a.creditsUsed),
    };
  }

  /** The caller's own numbers; nothing about anyone else. */
  async personal(organizationId: string, userId: string, range: UsageRange) {
    const month = monthStart();
    const [leadRows, leadsClosedThisMonth, taskRows, overdue, usage, monthUsage, voiceSeconds] = await Promise.all([
      this.repo.leadsByStatus(organizationId, userId),
      this.repo.leadsClosedSince(organizationId, month, userId),
      this.repo.tasksByStatus(organizationId, userId),
      this.repo.overdueTasks(organizationId, userId),
      this.credits.usageReport(organizationId, range, userId),
      this.credits.usageReport(organizationId, 'daily', userId),
      this.repo.voiceSeconds(organizationId, month, userId),
    ]);
    const thisMonth = monthUsage.series.filter((s) => s.period >= month.toISOString().slice(0, 10));
    return {
      generatedAt: new Date(),
      userId,
      leads: { ...leadTotals(leadRows), closedThisMonth: leadsClosedThisMonth },
      tasks: taskTotals(taskRows, overdue),
      ai: {
        periodStart: month,
        requests: thisMonth.reduce((t, s) => t + s.requests, 0),
        creditsUsed: thisMonth.reduce((t, s) => t + s.credits, 0),
        voiceMinutes: minutes(voiceSeconds),
        byFeature: usage.byFeature,
      },
      usage: { range: usage.range, series: usage.series },
    };
  }
}
