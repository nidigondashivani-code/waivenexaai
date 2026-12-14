import type { ActivityEntry } from "../activity/types";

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
  weight: number;
  earned: number;
}

/** Contract of GET /organizations/:id/dashboard/overview. Sections the caller can't read are absent. */
export interface DashboardOverview {
  generatedAt: string;
  organization: { id: string; name: string; slug: string; logoUrl: string | null; createdAt: string; planKey: string; planName: string };
  workspaces?: { total: number; active: number; archived: number };
  subscription?: {
    planKey: string;
    planName: string;
    status: string;
    billingCycle: string | null;
    renewsAt: string | null;
    cancelAtPeriodEnd: boolean;
    trialEndsAt: string | null;
    seats: number | null;
    source: "subscription" | "free";
  };
  storage?: { usedBytes: number; fileCount: number; quotaBytes: number | null };
  people?: { active: number; invited: number; deactivated: number; seatLimit: number | null };
  departments?: { total: number };
  teams?: { total: number };
  roles?: { custom: number };
  apiUsage?: { callsThisMonth: number; last14Days: DailyPoint[]; activeKeys: number };
  webhooks?: {
    endpoints: number;
    activeEndpoints: number;
    last7Days: { SUCCEEDED: number; FAILED: number; RETRYING: number; PENDING: number; total: number };
    successRate: number | null;
  };
  integrations?: { connected: number; total: number; errored: number };
  usage?: {
    periodStart: string;
    aiCredits: number;
    voiceMinutes: number;
    whatsappMessages: number;
    apiCalls: number;
    limits: { aiCredits: number | null; voiceMinutes: number | null; whatsappMessages: number | null; apiCalls: number | null };
  };
  security?: { score: number; grade: "A" | "B" | "C" | "D" | "F"; checks: SecurityCheck[]; mfaAdoption: { enabled: number; total: number } };
  recentActivity?: ActivityEntry[];
  system?: {
    database: { status: "up" | "down"; latencyMs: number | null };
    redis: "up" | "down" | "disabled";
    uptimeSeconds: number;
    version: string;
    nodeVersion: string;
  };
}
