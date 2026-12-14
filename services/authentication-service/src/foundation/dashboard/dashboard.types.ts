import type { ActivityView } from '../activity/activity-query.service.js';

export interface DailyPoint {
  /** YYYY-MM-DD (UTC) */
  date: string;
  count: number;
  errors: number;
}

export interface SecurityCheck {
  key: string;
  label: string;
  passed: boolean;
  /** Points this check is worth (they sum to 100) */
  weight: number;
  /** Points earned (partial for ratios such as 2FA adoption) */
  earned: number;
}

/**
 * GET organizations/:id/dashboard/overview. Every section except `organization` is optional: it is
 * omitted when the caller lacks the permission that guards the matching module.
 */
export interface DashboardOverview {
  generatedAt: string;
  organization: { id: string; name: string; slug: string; logoUrl: string | null; createdAt: string | Date; planKey: string; planName: string };
  workspaces?: { total: number; active: number; archived: number };
  subscription?: {
    planKey: string;
    planName: string;
    status: string;
    billingCycle: string | null;
    renewsAt: string | Date | null;
    cancelAtPeriodEnd: boolean;
    trialEndsAt: string | Date | null;
    seats: number | null;
    /** "subscription" when a subscription row exists, otherwise the implicit Free plan */
    source: 'subscription' | 'free';
  };
  /** quotaBytes from the plan (null = unlimited) */
  storage?: { usedBytes: number; fileCount: number; quotaBytes: number | null };
  /** seatLimit from the plan (null = unlimited) */
  people?: { active: number; invited: number; deactivated: number; seatLimit: number | null };
  departments?: { total: number };
  teams?: { total: number };
  roles?: { custom: number };
  apiUsage?: { callsThisMonth: number; last14Days: DailyPoint[]; activeKeys: number };
  webhooks?: {
    endpoints: number;
    activeEndpoints: number;
    last7Days: { SUCCEEDED: number; FAILED: number; RETRYING: number; PENDING: number; total: number };
    /** 0–100, null when nothing was delivered */
    successRate: number | null;
  };
  integrations?: { connected: number; total: number; errored: number };
  usage?: {
    periodStart: string;
    aiCredits: number;
    voiceMinutes: number;
    whatsappMessages: number;
    apiCalls: number;
    /** Monthly plan limits (null = unlimited) */
    limits: { aiCredits: number | null; voiceMinutes: number | null; whatsappMessages: number | null; apiCalls: number | null };
  };
  security?: { score: number; grade: 'A' | 'B' | 'C' | 'D' | 'F'; checks: SecurityCheck[]; mfaAdoption: { enabled: number; total: number } };
  recentActivity?: ActivityView[];
  system?: {
    database: { status: 'up' | 'down'; latencyMs: number | null };
    redis: 'up' | 'down' | 'disabled';
    uptimeSeconds: number;
    version: string;
    nodeVersion: string;
  };
}
