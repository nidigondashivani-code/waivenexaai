import type { UsageMetric } from '#app/services/billing/usage.service.js';

/**
 * Plan catalog. The plans live in the `subscription_plans` table: platform administrators change
 * prices, limits and trial length there, and every module reads the same numbers through this file:
 *   import { planLimits } from './plans.js';
 *   if (used >= planLimits(sub.planKey).voiceMinutes) …
 * `DEFAULT_PLANS` is only what a new database starts with. `CreditService.ensurePlans()` writes the
 * missing rows and then loads the table into this registry (`setPlanCatalog`).
 * Prices are in minor units (cents / paise). `null` limit = unlimited.
 */
export const BILLING_CURRENCIES = ['USD', 'INR'] as const;
export type BillingCurrency = (typeof BILLING_CURRENCIES)[number];

/** The plan every organization starts on: a free trial of `trialDays`. */
export const TRIAL_PLAN_ID = 'free';
/** Plan keys: lowercase letters, digits, - and _. */
export const PLAN_KEY_PATTERN = /^[a-z0-9_-]{2,40}$/;
export type PlanId = string;

export type BillingCycleName = 'MONTHLY' | 'YEARLY';

export interface PlanLimits {
  /** Active members */
  seats: number | null;
  /** Voice agents */
  agents: number | null;
  /** Knowledge documents */
  documents: number | null;
  storageGb: number | null;
  /** Per billing period */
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
  /** Free-trial length in days (0 = not a trial plan) */
  trialDays: number;
  /** Priced per customer: not available in self-service */
  custom: boolean;
  limits: PlanLimits;
  features: string[];
  /** Highlight in the comparison table */
  recommended?: boolean;
  active: boolean;
}

/** The plan row as stored; the registry is built from these. */
export interface PlanRow {
  key: string;
  name: string;
  description?: string | null;
  sortOrder: number;
  price: number;
  currency: string;
  yearlyPrice?: number | null;
  priceUsd?: number | null;
  yearlyPriceUsd?: number | null;
  customPricing: boolean;
  trialDays: number;
  monthlyCredits: number;
  voiceMinutes: number;
  aiRequests: number;
  whatsappMessages: number;
  storageGb: number;
  teamLimit?: number | null;
  maxAgents?: number | null;
  maxDocuments?: number | null;
  features: string[];
  recommended: boolean;
  active: boolean;
}

const row = (r: Omit<PlanRow, 'currency' | 'active'>): PlanRow => ({ currency: 'INR', active: true, ...r });

/** What a new database is seeded with. After that the table is the source of truth. */
export const DEFAULT_PLANS: readonly PlanRow[] = [
  row({
    key: 'free', name: 'Free Trial', description: 'Try GAVOX AI free for 2 days. No card needed.', sortOrder: 0,
    price: 0, yearlyPrice: 0, priceUsd: 0, yearlyPriceUsd: 0, customPricing: false, trialDays: 2,
    monthlyCredits: 1_000, voiceMinutes: 50, teamLimit: 1, maxAgents: 1, maxDocuments: 10, storageGb: 1, whatsappMessages: 100, aiRequests: 10_000,
    features: ['1,000 AI credits', '50 voice minutes', '1 voice agent', '1 user', '10 knowledge documents'], recommended: false,
  }),
  row({
    key: 'starter', name: 'Starter', description: 'For small teams getting started with AI voice agents.', sortOrder: 1,
    price: 99_900, yearlyPrice: 999_000, priceUsd: 1_200, yearlyPriceUsd: 12_000, customPricing: false, trialDays: 0,
    monthlyCredits: 10_000, voiceMinutes: 500, teamLimit: 5, maxAgents: 2, maxDocuments: 100, storageGb: 10, whatsappMessages: 2_000, aiRequests: 100_000,
    features: ['10,000 AI credits a month', '500 voice minutes', '2 voice agents', '5 users', '100 knowledge documents', 'Email support'], recommended: false,
  }),
  row({
    key: 'professional', name: 'Professional', description: 'For growing teams running daily operations on GAVOX AI.', sortOrder: 2,
    price: 499_900, yearlyPrice: 4_999_000, priceUsd: 5_900, yearlyPriceUsd: 59_000, customPricing: false, trialDays: 0,
    monthlyCredits: 75_000, voiceMinutes: 5_000, teamLimit: 25, maxAgents: 10, maxDocuments: null, storageGb: 100, whatsappMessages: 10_000, aiRequests: 1_000_000,
    features: ['75,000 AI credits a month', '5,000 voice minutes', '10 voice agents', '25 users', 'Unlimited knowledge documents', 'Priority support'], recommended: true,
  }),
  row({
    key: 'business', name: 'Business', description: 'For larger teams with high call volumes.', sortOrder: 3,
    price: 1_499_900, yearlyPrice: 14_999_000, priceUsd: 17_900, yearlyPriceUsd: 179_000, customPricing: false, trialDays: 0,
    monthlyCredits: 250_000, voiceMinutes: 20_000, teamLimit: 100, maxAgents: 50, maxDocuments: null, storageGb: 500, whatsappMessages: 50_000, aiRequests: 5_000_000,
    features: ['250,000 AI credits a month', '20,000 voice minutes', '50 voice agents', '100 users', 'Unlimited knowledge documents', 'SSO and IP allowlist'], recommended: false,
  }),
  row({
    key: 'enterprise', name: 'Enterprise', description: 'Custom pricing, credits and limits for large organizations.', sortOrder: 4,
    price: 0, yearlyPrice: 0, priceUsd: 0, yearlyPriceUsd: 0, customPricing: true, trialDays: 0,
    monthlyCredits: 1_000_000, voiceMinutes: 100_000, teamLimit: null, maxAgents: null, maxDocuments: null, storageGb: 1_000, whatsappMessages: 100_000, aiRequests: 10_000_000,
    features: ['Custom AI credits', 'Unlimited users', 'Unlimited voice agents', 'Dedicated success manager', 'Custom contract'], recommended: false,
  }),
];

/** Rough INR→USD conversion for a plan that has no USD price set (₹85 ≈ $1), rounded to whole dollars. */
const toUsd = (paise: number) => Math.round(paise / 85 / 100) * 100;

export function toPlanDefinition(r: PlanRow): PlanDefinition {
  const inrMonthly = r.currency === 'USD' ? r.price * 85 : r.price;
  const inrYearly = r.yearlyPrice ?? inrMonthly * 10;
  const usdMonthly = r.priceUsd ?? (r.currency === 'USD' ? r.price : toUsd(inrMonthly));
  return {
    id: r.key,
    name: r.name,
    description: r.description ?? '',
    rank: r.sortOrder,
    prices: {
      INR: { monthly: inrMonthly, yearly: inrYearly },
      USD: { monthly: usdMonthly, yearly: r.yearlyPriceUsd ?? usdMonthly * 10 },
    },
    trialDays: r.trialDays,
    custom: r.customPricing,
    limits: {
      seats: r.teamLimit ?? null,
      agents: r.maxAgents ?? null,
      documents: r.maxDocuments ?? null,
      storageGb: r.storageGb,
      aiCredits: r.monthlyCredits,
      voiceMinutes: r.voiceMinutes,
      whatsappMessages: r.whatsappMessages,
      apiCalls: r.aiRequests,
    },
    features: r.features,
    recommended: r.recommended,
    active: r.active,
  };
}

let catalog: PlanDefinition[] = [];
let byId = new Map<string, PlanDefinition>();

/** Replaces the in-memory catalog with the rows of `subscription_plans` (or the defaults). */
export function setPlanCatalog(rows: readonly PlanRow[]): void {
  catalog = rows.map(toPlanDefinition).sort((a, b) => a.rank - b.rank);
  byId = new Map(catalog.map((p) => [p.id, p]));
}
setPlanCatalog(DEFAULT_PLANS);

/** Every plan, in display order (inactive ones included: organizations may still be on them). */
export const allPlans = (): readonly PlanDefinition[] => catalog;
/** Plans that can be chosen today. */
export const activePlans = (): readonly PlanDefinition[] => catalog.filter((p) => p.active);

export const isPlanId = (id: string): boolean => byId.has(id);

export function getPlan(id: string): PlanDefinition | undefined {
  return byId.get(id);
}

/** The plan new organizations start on. */
export function trialPlan(): PlanDefinition {
  return byId.get(TRIAL_PLAN_ID) ?? toPlanDefinition(DEFAULT_PLANS[0]!);
}

/** Limits for a plan key; unknown keys get the trial limits (fail closed). */
export function planLimits(planId: string): PlanLimits {
  return (byId.get(planId) ?? trialPlan()).limits;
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
