import type { UsageMetric } from '#modules/foundation/billing/services/usage.service.js';

/**
 * Plan catalog. Plans live in code (not the database) so limits are versioned with the platform and
 * every module reads the same numbers:
 *   import { planLimits } from './plans.js';
 *   if (used >= planLimits(sub.planKey).voiceMinutes) …
 * Prices are in minor units (cents / paise). `null` limit = unlimited.
 */
export const BILLING_CURRENCIES = ['USD', 'INR'] as const;
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

export const PLAN_IDS = ['free', 'starter', 'growth', 'enterprise'] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type BillingCycleName = 'MONTHLY' | 'YEARLY';

export interface PlanLimits {
  /** Active members */
  seats: number | null;
  storageGb: number | null;
  /** Per calendar month */
  aiCredits: number | null;
  voiceMinutes: number | null;
  whatsappMessages: number | null;
  apiCalls: number | null;
}

export interface PlanPrice {
  monthly: number;
  yearly: number;
}

export interface PlanDefinition {
  id: PlanId;
  name: string;
  description: string;
  /** Display order / upgrade direction */
  rank: number;
  prices: Record<BillingCurrency, PlanPrice>;
  limits: PlanLimits;
  features: string[];
  /** Highlight in the comparison table */
  recommended?: boolean;
}

export const PLANS: readonly PlanDefinition[] = [
  {
    id: 'free',
    name: 'Free',
    description: 'For individuals and small teams getting started.',
    rank: 0,
    prices: { USD: { monthly: 0, yearly: 0 }, INR: { monthly: 0, yearly: 0 } },
    limits: { seats: 3, storageGb: 1, aiCredits: 1_000, voiceMinutes: 30, whatsappMessages: 100, apiCalls: 10_000 },
    features: ['Up to 3 members', '1 GB storage', 'Community support'],
  },
  {
    id: 'starter',
    name: 'Starter',
    description: 'For growing teams that need more room.',
    rank: 1,
    prices: { USD: { monthly: 2_900, yearly: 29_000 }, INR: { monthly: 199_900, yearly: 1_999_000 } },
    limits: { seats: 10, storageGb: 10, aiCredits: 20_000, voiceMinutes: 500, whatsappMessages: 2_000, apiCalls: 100_000 },
    features: ['Up to 10 members', '10 GB storage', 'Email support', 'Audit log'],
  },
  {
    id: 'growth',
    name: 'Growth',
    description: 'For established teams running their business on GAVOX AI.',
    rank: 2,
    prices: { USD: { monthly: 9_900, yearly: 99_000 }, INR: { monthly: 699_900, yearly: 6_999_000 } },
    limits: { seats: 50, storageGb: 100, aiCredits: 100_000, voiceMinutes: 3_000, whatsappMessages: 10_000, apiCalls: 1_000_000 },
    features: ['Up to 50 members', '100 GB storage', 'Priority support', 'SSO (OIDC)', 'IP allowlist'],
    recommended: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    description: 'For large organizations with advanced security and scale.',
    rank: 3,
    prices: { USD: { monthly: 49_900, yearly: 499_000 }, INR: { monthly: 3_499_900, yearly: 34_999_000 } },
    limits: { seats: null, storageGb: 1_000, aiCredits: 1_000_000, voiceMinutes: 20_000, whatsappMessages: 100_000, apiCalls: 10_000_000 },
    features: ['Unlimited members', '1 TB storage', 'Dedicated success manager', 'SSO & enforced 2FA', 'Custom contracts'],
  },
];

const BY_ID = new Map(PLANS.map((p) => [p.id, p]));

export const isPlanId = (id: string): id is PlanId => BY_ID.has(id as PlanId);

export function getPlan(id: string): PlanDefinition | undefined {
  return BY_ID.get(id as PlanId);
}

/** Limits for a plan key; unknown keys get the Free limits (fail closed). */
export function planLimits(planId: string): PlanLimits {
  return (BY_ID.get(planId as PlanId) ?? BY_ID.get('free')!).limits;
}

export function planPrice(plan: PlanDefinition, currency: BillingCurrency, cycle: BillingCycleName): number {
  return cycle === 'YEARLY' ? plan.prices[currency].yearly : plan.prices[currency].monthly;
}

export const isBillingCurrency = (c: string | null | undefined): c is BillingCurrency =>
  !!c && (BILLING_CURRENCIES as readonly string[]).includes(c);

/** Metered usage metric → plan limit field. */
export const METRIC_LIMIT_FIELD: Record<UsageMetric, keyof PlanLimits> = {
  ai_credits: 'aiCredits',
  voice_minutes: 'voiceMinutes',
  whatsapp_messages: 'whatsappMessages',
  api_calls: 'apiCalls',
};
