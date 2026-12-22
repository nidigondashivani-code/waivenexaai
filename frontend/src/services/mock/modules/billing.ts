/**
 * Mock Billing (backend/src/modules/foundation/billing) with the "manual" provider:
 * plan changes apply immediately and issue an open invoice that can be settled with "Record payment".
 * Coupon WELCOME20 (20% off any paid plan) always works.
 *
 * Where things live (other modules / the dashboard can read these):
 *   currentSubscription(db, orgId)  SubscriptionRow (singleton "subscriptions"; planKey is a PlanId:
 *                                   free | starter | growth (shown as "Business") | enterprise)
 *   planLimits(planKey) / PLANS     plan catalog (src/services/mock/data/billing.json)
 *   usageSummary(db, orgId)         the API's UsageSummary (seats, storage, AI credits, voice minutes,
 *                                   WhatsApp messages, API calls) — metered totals in singleton "usage"
 *   recordUsage(db, orgId, metric, n)  add metered usage (ai_credits | voice_minutes | whatsapp_messages | api_calls)
 *   tables "invoices", "payments", "paymentMethods"; table "coupons" (platform-wide); singleton "billingAccounts"
 */
import type {
  BillingAccount,
  BillingCurrency,
  BillingCycle,
  BillingOverview,
  Coupon,
  CurrentSubscription,
  Invoice,
  InvoiceDetail,
  InvoiceLine,
  Payment,
  PaymentMethod,
  PaymentMethodType,
  PlanCatalog,
  PlanId,
  PlanLimits,
  PlanQuote,
  PublicPlanCatalog,
  Subscription,
  SubscriptionPayment,
  SubscriptionState,
  UsageMetric,
  UsageSummary,
} from "@/features/foundation/billing/models/types";
import data from "../data/billing.json";
import { badRequest, conflict, daysAgo, daysFromNow, file, matchesSearch, MockHttpError, notFound, nowIso, paginate, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import { singleton, table, type MockDb } from "../core/tables";
import { orgLocalization } from "./organization";

const MODULE = "Billing";
const GB = 1024 ** 3;
const DAY = 86_400_000;
const INVOICE_DUE_DAYS = 14;
const PROVIDER = { name: "manual" as const, configured: true, hostedCheckout: false };

/* ── plan catalog ───────────────────────────────────────────────────────── */

export interface PlanDefinition {
  id: PlanId;
  name: string;
  description: string;
  rank: number;
  prices: Record<BillingCurrency, { monthly: number; yearly: number }>;
  limits: PlanLimits;
  features: string[];
  recommended?: boolean;
}

export const PLANS = data.plans as PlanDefinition[];
export const getPlan = (id: string | null | undefined) => PLANS.find((p) => p.id === id);
/** Plan id for an organization's `planKey` ("business" is the seed's name for the Growth/Business plan). */
export const normalizePlanId = (key: string | null | undefined): PlanId => (key === "business" ? "growth" : (getPlan(key)?.id ?? "free"));
/** Limits for a plan key; unknown keys get the Free limits. */
export const planLimits = (key: string | null | undefined): PlanLimits => getPlan(normalizePlanId(key))!.limits;
const planPrice = (p: PlanDefinition, currency: BillingCurrency, cycle: BillingCycle) => (cycle === "YEARLY" ? p.prices[currency].yearly : p.prices[currency].monthly);

function requirePlan(id: unknown): PlanDefinition {
  const plan = getPlan(String(id ?? ""));
  if (!plan) throw badRequest(`Unknown plan "${String(id)}"`, "PLAN_NOT_FOUND");
  return plan;
}

/* ── storage shapes ─────────────────────────────────────────────────────── */

export interface SubscriptionRow {
  id: string;
  organizationId: string;
  planKey: PlanId;
  status: Subscription["status"];
  billingCycle: BillingCycle;
  seats: number;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
  couponCode: string | null;
  provider: string;
}

export interface InvoiceRow extends Invoice {
  organizationId: string;
  lineItems: InvoiceLine[];
}

export interface PaymentRow extends Omit<Payment, "invoiceNumber"> {
  organizationId: string;
}

export interface PaymentMethodRow {
  id: string;
  organizationId: string;
  type: PaymentMethodType;
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
  holderName: string | null;
  isDefault: boolean;
  provider: string;
  providerRef: string;
  createdAt: string;
}

export interface CouponRow {
  code: string;
  description: string | null;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  validUntil: string | null;
  planIds: string[];
  active: boolean;
  maxRedemptions: number | null;
  redemptions: number;
}

type AccountRow = Omit<BillingAccount, "organizationId" | "currency"> & { currency: BillingCurrency | null };

export const METERED = ["ai_credits", "voice_minutes", "whatsapp_messages", "api_calls"] as const;
export type MeteredMetric = (typeof METERED)[number];
const METRIC_LIMIT: Record<MeteredMetric, keyof PlanLimits> = { ai_credits: "aiCredits", voice_minutes: "voiceMinutes", whatsapp_messages: "whatsappMessages", api_calls: "apiCalls" };
const METRIC_META: Record<string, { label: string; unit: string }> = {
  seats: { label: "Seats", unit: "members" },
  storage: { label: "Storage", unit: "bytes" },
  ai_credits: { label: "AI credits", unit: "credits" },
  voice_minutes: { label: "Voice minutes", unit: "minutes" },
  whatsapp_messages: { label: "WhatsApp messages", unit: "messages" },
  api_calls: { label: "API calls", unit: "calls" },
};

const invoicesTable = (db: MockDb) => table<InvoiceRow>(db, "invoices");
const paymentsTable = (db: MockDb) => table<PaymentRow>(db, "payments");
const methodsTable = (db: MockDb) => table<PaymentMethodRow>(db, "paymentMethods");
const couponsTable = (db: MockDb) => table<CouponRow>(db, "coupons");
const accountOf = (db: MockDb, organizationId: string) =>
  singleton<AccountRow>(db, "billingAccounts", organizationId, () => ({
    billingEmail: null,
    companyName: null,
    taxId: null,
    addressLine1: null,
    addressLine2: null,
    city: null,
    region: null,
    postalCode: null,
    country: null,
    currency: null,
    updatedAt: null,
  }));
/** Metered usage per organization: { "YYYY-MM": { ai_credits, voice_minutes, … } } */
const usageOf = (db: MockDb, organizationId: string) => singleton<Record<string, Record<MeteredMetric, number>>>(db, "usage", organizationId, () => ({}));

/* ── dates ──────────────────────────────────────────────────────────────── */

export function addMonths(iso: string | Date, months: number): string {
  const d = new Date(iso);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.toISOString();
}
const cycleMonths = (c: BillingCycle) => (c === "YEARLY" ? 12 : 1);
const fmtDay = (iso: string) => iso.slice(0, 10);
const monthKey = (d = new Date()) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const money = (minor: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(minor / 100);

/* ── usage ──────────────────────────────────────────────────────────────── */

export function recordUsage(db: MockDb, organizationId: string, metric: MeteredMetric, quantity = 1) {
  if (quantity <= 0) return;
  const store = usageOf(db, organizationId);
  const key = monthKey();
  store[key] ??= { ai_credits: 0, voice_minutes: 0, whatsapp_messages: 0, api_calls: 0 };
  store[key][metric] += quantity;
}

/** Metered totals for the month containing `at`. */
export function meteredTotals(db: MockDb, organizationId: string, at = new Date()): Record<MeteredMetric, number> {
  const zero: Record<MeteredMetric, number> = { ai_credits: 0, voice_minutes: 0, whatsapp_messages: 0, api_calls: 0 };
  return Object.assign(zero, usageOf(db, organizationId)[monthKey(at)]);
}

const activeMembers = (db: MockDb, organizationId: string) => db.memberships.filter((m) => m.organizationId === organizationId && m.status === "ACTIVE").length;
const storageBytes = (db: MockDb, organizationId: string) =>
  table<{ organizationId: string; size: number }>(db, "files")
    .filter((f) => f.organizationId === organizationId)
    .reduce((t, f) => t + f.size, 0);

/* ── subscription ───────────────────────────────────────────────────────── */

/** Invoice currency: the billing account's, else INR for INR organizations, else USD. */
export function billingCurrency(db: MockDb, organizationId: string): BillingCurrency {
  const acc = accountOf(db, organizationId).currency;
  if (acc === "USD" || acc === "INR") return acc;
  return orgLocalization(db, organizationId).currency === "INR" ? "INR" : "USD";
}

function nextInvoiceNumber(db: MockDb, at = new Date()): string {
  const prefix = `WN-${at.getUTCFullYear()}-`;
  const max = invoicesTable(db)
    .filter((i) => i.number.startsWith(prefix))
    .reduce((m, i) => Math.max(m, Number(i.number.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(max + 1).padStart(6, "0")}`;
}

function issueInvoice(
  db: MockDb,
  organizationId: string,
  input: { currency: string; lineItems: InvoiceLine[]; discount: number; periodStart: string; periodEnd: string; paid?: boolean; at?: string },
): InvoiceRow {
  const subtotal = Math.max(0, input.lineItems.reduce((t, l) => t + l.amount, 0));
  const discount = Math.min(subtotal, Math.max(0, input.discount));
  const total = subtotal - discount;
  const at = input.at ?? nowIso();
  const paid = !!input.paid || total === 0;
  const row: InvoiceRow = {
    id: uid("inv"),
    organizationId,
    number: nextInvoiceNumber(db, new Date(at)),
    status: paid ? "PAID" : "OPEN",
    currency: input.currency,
    subtotal,
    discount,
    tax: 0,
    total,
    lineItems: input.lineItems,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    dueAt: paid ? null : new Date(new Date(at).getTime() + INVOICE_DUE_DAYS * DAY).toISOString(),
    paidAt: paid ? at : null,
    createdAt: at,
  };
  invoicesTable(db).push(row);
  return row;
}

function couponStillValid(db: MockDb, code: string | null, planId: string, currency: string): CouponRow | null {
  if (!code) return null;
  const c = couponsTable(db).find((x) => x.code === code);
  if (!c || !c.active || (c.validUntil && new Date(c.validUntil).getTime() <= Date.now())) return null;
  if (c.planIds.length > 0 && !c.planIds.includes(planId)) return null;
  if (c.amountOff != null && c.currency && c.currency.toUpperCase() !== currency) return null;
  return c;
}

const discountFor = (c: Pick<CouponRow, "percentOff" | "amountOff"> | null, amount: number) => {
  if (!c || amount <= 0) return 0;
  if (c.percentOff != null) return Math.min(amount, Math.round((amount * c.percentOff) / 100));
  if (c.amountOff != null) return Math.min(amount, c.amountOff);
  return 0;
};

/**
 * The organization's subscription, created on its plan (Free for new organizations) on first use.
 * Ended periods roll forward: scheduled cancellations fall back to Free, paid plans renew with an invoice.
 */
export function currentSubscription(db: MockDb, organizationId: string): SubscriptionRow {
  const sub = singleton<SubscriptionRow>(db, "subscriptions", organizationId, (id) => {
    const now = nowIso();
    const org = db.organizations.find((o) => o.id === id);
    const planKey = normalizePlanId(org?.planKey);
    return {
      id: uid("sub"),
      organizationId: id,
      planKey,
      status: "ACTIVE",
      billingCycle: "MONTHLY",
      seats: getPlan(planKey)!.limits.seats ?? 1,
      currentPeriodStart: now,
      currentPeriodEnd: addMonths(now, 1),
      cancelAtPeriodEnd: false,
      trialEndsAt: null,
      couponCode: null,
      provider: PROVIDER.name,
    };
  });
  // Roll forward ended periods.
  for (let i = 0; i < 36 && new Date(sub.currentPeriodEnd).getTime() <= Date.now(); i++) {
    const start = sub.currentPeriodEnd;
    if (sub.cancelAtPeriodEnd && sub.planKey !== "free") {
      Object.assign(sub, { planKey: "free", billingCycle: "MONTHLY", seats: 3, cancelAtPeriodEnd: false, couponCode: null, currentPeriodStart: start, currentPeriodEnd: addMonths(start, 1) });
      continue;
    }
    const end = addMonths(start, cycleMonths(sub.billingCycle));
    sub.currentPeriodStart = start;
    sub.currentPeriodEnd = end;
    const plan = getPlan(sub.planKey)!;
    const currency = billingCurrency(db, organizationId);
    const price = planPrice(plan, currency, sub.billingCycle);
    if (price > 0) {
      const coupon = couponStillValid(db, sub.couponCode, plan.id, currency);
      issueInvoice(db, organizationId, {
        currency,
        lineItems: [{ description: `${plan.name} plan, ${sub.billingCycle === "YEARLY" ? "yearly" : "monthly"} renewal (${fmtDay(start)} – ${fmtDay(end)})`, quantity: 1, unitAmount: price, amount: price }],
        discount: discountFor(coupon, price),
        periodStart: start,
        periodEnd: end,
        at: start,
      });
    }
  }
  // PAST_DUE while any invoice is overdue.
  if (sub.status !== "CANCELED" && sub.status !== "TRIALING") {
    const overdue = invoicesTable(db).some((i) => i.organizationId === organizationId && i.status === "OPEN" && i.dueAt && new Date(i.dueAt).getTime() < Date.now());
    sub.status = overdue ? "PAST_DUE" : "ACTIVE";
  }
  const org = db.organizations.find((o) => o.id === organizationId);
  if (org && org.planKey !== sub.planKey && normalizePlanId(org.planKey) !== sub.planKey) org.planKey = sub.planKey;
  return sub;
}

function subscriptionView(db: MockDb, sub: SubscriptionRow): Subscription {
  const currency = billingCurrency(db, sub.organizationId);
  const plan = getPlan(sub.planKey) ?? getPlan("free")!;
  return {
    id: sub.id,
    planId: plan.id,
    planName: plan.name,
    status: sub.status,
    billingCycle: sub.billingCycle,
    seats: sub.seats,
    price: planPrice(plan, currency, sub.billingCycle),
    currency,
    currentPeriodStart: sub.currentPeriodStart,
    currentPeriodEnd: sub.currentPeriodEnd,
    renewsAt: plan.id !== "free" && !sub.cancelAtPeriodEnd ? sub.currentPeriodEnd : null,
    cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
    trialEndsAt: sub.trialEndsAt,
    couponCode: sub.couponCode,
    provider: sub.provider,
    limits: { ...plan.limits },
  };
}

/** The API's UsageSummary for the current calendar month. */
export function usageSummary(db: MockDb, organizationId: string): UsageSummary {
  const sub = currentSubscription(db, organizationId);
  const plan = getPlan(sub.planKey)!;
  const now = new Date();
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const periodEnd = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const metered = meteredTotals(db, organizationId, now);
  const metric = (key: string, used: number, limit: number | null): UsageMetric => ({
    key,
    ...METRIC_META[key]!,
    used,
    limit,
    percent: limit === null ? null : limit === 0 ? (used > 0 ? 100 : 0) : Math.min(100, Math.round((used / limit) * 1000) / 10),
    exceeded: limit !== null && used > limit,
  });
  return {
    planId: plan.id,
    planName: plan.name,
    periodStart: periodStart.toISOString(),
    periodEnd: periodEnd.toISOString(),
    metrics: [
      metric("seats", activeMembers(db, organizationId), plan.limits.seats),
      metric("storage", storageBytes(db, organizationId), plan.limits.storageGb === null ? null : plan.limits.storageGb * GB),
      ...METERED.map((m) => metric(m, metered[m], plan.limits[METRIC_LIMIT[m]])),
    ],
  };
}

/* ── views ──────────────────────────────────────────────────────────────── */

const couponView = (c: CouponRow): Coupon => ({
  code: c.code,
  description: c.description,
  percentOff: c.percentOff,
  amountOff: c.amountOff,
  currency: c.currency,
  validUntil: c.validUntil,
  planIds: [...c.planIds],
});

const invoiceView = ({ organizationId: _o, lineItems: _l, ...i }: InvoiceRow): Invoice => ({ ...i });

function paymentView(db: MockDb, p: PaymentRow): Payment {
  const { organizationId: _o, ...rest } = p;
  return { ...rest, invoiceNumber: p.invoiceId ? (invoicesTable(db).find((i) => i.id === p.invoiceId)?.number ?? null) : null };
}

function methodLabel(m: { type: string; brand: string | null; last4: string | null }): string {
  const name = m.type === "card" ? (m.brand ? m.brand[0]!.toUpperCase() + m.brand.slice(1) : "Card") : m.type === "upi" ? "UPI" : "Bank account";
  return m.last4 ? `${name} •••• ${m.last4}` : name;
}

function methodView(m: PaymentMethodRow): PaymentMethod {
  const now = new Date();
  const expired = m.expYear != null && m.expMonth != null && (m.expYear < now.getUTCFullYear() || (m.expYear === now.getUTCFullYear() && m.expMonth < now.getUTCMonth() + 1));
  return {
    id: m.id,
    type: m.type,
    brand: m.brand,
    last4: m.last4,
    expMonth: m.expMonth,
    expYear: m.expYear,
    holderName: m.holderName,
    isDefault: m.isDefault,
    provider: m.provider,
    label: methodLabel(m),
    expired,
    createdAt: m.createdAt,
  };
}

const accountView = (db: MockDb, organizationId: string): BillingAccount => {
  const { currency: _c, ...row } = accountOf(db, organizationId);
  return { organizationId, ...row, currency: billingCurrency(db, organizationId) };
};

function invoiceDetail(db: MockDb, inv: InvoiceRow): InvoiceDetail {
  const payments = paymentsTable(db)
    .filter((p) => p.invoiceId === inv.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((p) => paymentView(db, p));
  return { ...invoiceView(inv), lineItems: inv.lineItems.map((l) => ({ ...l })), payments };
}

/* ── coupons & quotes ───────────────────────────────────────────────────── */

function checkCoupon(db: MockDb, code: unknown, planId: string, currency: string): CouponRow {
  const c = couponsTable(db).find((x) => x.code === String(code ?? "").trim().toUpperCase());
  if (!c) throw new MockHttpError(404, "COUPON_NOT_FOUND", "That coupon code does not exist");
  if (!c.active) throw badRequest("This coupon is no longer active", "COUPON_INACTIVE");
  if (c.validUntil && new Date(c.validUntil).getTime() <= Date.now()) throw badRequest("This coupon has expired", "COUPON_EXPIRED");
  if (c.maxRedemptions != null && c.redemptions >= c.maxRedemptions) throw badRequest("This coupon has reached its redemption limit", "COUPON_EXHAUSTED");
  if (c.planIds.length > 0 && !c.planIds.includes(planId)) throw badRequest("This coupon does not apply to the selected plan", "COUPON_NOT_APPLICABLE");
  if (c.amountOff != null && c.currency && c.currency.toUpperCase() !== currency) {
    throw badRequest(`This coupon is only valid for payments in ${c.currency.toUpperCase()}`, "COUPON_CURRENCY_MISMATCH");
  }
  return c;
}

const currentPeriodUnpaidInvoice = (db: MockDb, sub: SubscriptionRow) =>
  invoicesTable(db)
    .filter((i) => i.organizationId === sub.organizationId && i.status === "OPEN" && i.periodStart >= sub.currentPeriodStart)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];

function blockersFor(db: MockDb, organizationId: string, plan: PlanDefinition) {
  const blockers: { code: string; message: string }[] = [];
  const members = activeMembers(db, organizationId);
  if (plan.limits.seats !== null && members > plan.limits.seats) {
    blockers.push({
      code: "SEAT_LIMIT_EXCEEDED",
      message: `${plan.name} allows ${plan.limits.seats} members and you have ${members}. Deactivate ${members - plan.limits.seats} first.`,
    });
  }
  if (plan.limits.storageGb !== null) {
    const used = storageBytes(db, organizationId);
    if (used > plan.limits.storageGb * GB) {
      blockers.push({ code: "STORAGE_LIMIT_EXCEEDED", message: `${plan.name} includes ${plan.limits.storageGb} GB of storage and you use ${(used / GB).toFixed(1)} GB. Delete files first.` });
    }
  }
  return blockers;
}

function quote(db: MockDb, organizationId: string, planId: unknown, cycleRaw: unknown, couponCode?: unknown): PlanQuote & { couponRow: CouponRow | null } {
  const plan = requirePlan(planId);
  if (cycleRaw !== "MONTHLY" && cycleRaw !== "YEARLY") throw badRequest("billingCycle must be MONTHLY or YEARLY");
  const cycle = cycleRaw as BillingCycle;
  const sub = currentSubscription(db, organizationId);
  if (sub.planKey === plan.id && sub.billingCycle === cycle) {
    throw conflict(`You are already on the ${plan.name} plan (${cycle.toLowerCase()})`, "PLAN_UNCHANGED");
  }
  const currency = billingCurrency(db, organizationId);
  const current = getPlan(sub.planKey) ?? getPlan("free")!;
  const now = Date.now();
  const price = planPrice(plan, currency, cycle);
  const periodStart = new Date(now).toISOString();
  const periodEnd = addMonths(periodStart, cycleMonths(cycle));

  const unpaid = currentPeriodUnpaidInvoice(db, sub);
  const currentPrice = planPrice(current, currency, sub.billingCycle);
  const startMs = new Date(sub.currentPeriodStart).getTime();
  const endMs = new Date(sub.currentPeriodEnd).getTime();
  const span = endMs - startMs;
  const remaining = span > 0 ? Math.min(1, Math.max(0, (endMs - now) / span)) : 0;
  const credit = unpaid || currentPrice === 0 ? 0 : Math.min(Math.round(currentPrice * remaining), price);

  const lineItems: InvoiceLine[] = [];
  if (price > 0) {
    lineItems.push({ description: `${plan.name} plan, ${cycle === "YEARLY" ? "yearly" : "monthly"} (${fmtDay(periodStart)} – ${fmtDay(periodEnd)})`, quantity: 1, unitAmount: price, amount: price });
  }
  if (credit > 0) lineItems.push({ description: `Unused time on ${current.name} plan`, quantity: 1, unitAmount: -credit, amount: -credit });
  const subtotal = Math.max(0, price - credit);
  const couponRow = couponCode ? checkCoupon(db, couponCode, plan.id, currency) : null;
  const discount = discountFor(couponRow, subtotal);
  const total = subtotal - discount;
  const direction: PlanQuote["direction"] = plan.rank > current.rank ? "upgrade" : plan.rank < current.rank ? "downgrade" : "cycle_change";
  const m = (n: number) => money(n, currency);
  const parts = [
    price > 0
      ? `${plan.name} (${cycle.toLowerCase()}) costs ${m(price)} and your new billing period runs ${fmtDay(periodStart)} to ${fmtDay(periodEnd)}.`
      : `The ${plan.name} plan is free; the switch takes effect immediately.`,
  ];
  if (credit > 0) parts.push(`You get a ${m(credit)} credit for the unused ${Math.round(remaining * 100)}% of your current ${current.name} period.`);
  if (unpaid && currentPrice > 0) parts.push(`Your unpaid invoice ${unpaid.number} for the current period is voided and replaced, so no credit applies.`);
  if (currentPrice > 0 && Math.round(currentPrice * remaining) > price && !unpaid) {
    parts.push("Your unused credit is larger than the new price; the difference is not refunded automatically. Contact support for a refund.");
  }
  if (discount > 0) parts.push(`Coupon ${couponRow!.code} saves ${m(discount)}.`);
  parts.push(total > 0 ? `Due now: ${m(total)}.` : "Nothing is due now.");
  return {
    planId: plan.id,
    planName: plan.name,
    billingCycle: cycle,
    currency,
    direction,
    price,
    credit,
    lineItems,
    subtotal,
    discount,
    tax: 0,
    total,
    coupon: couponRow ? couponView(couponRow) : null,
    periodStart,
    periodEnd,
    note: parts.join(" "),
    blockers: blockersFor(db, organizationId, plan),
    couponRow,
  };
}

const subAudit = (s: SubscriptionRow) => ({
  id: s.id,
  planKey: s.planKey,
  status: s.status,
  billingCycle: s.billingCycle,
  seats: s.seats,
  cancelAtPeriodEnd: s.cancelAtPeriodEnd,
  couponCode: s.couponCode,
  currentPeriodEnd: s.currentPeriodEnd,
});

const log = (ctx: OrgContext, action: string, description: string, target: { type: string; id: string }, metadata?: Record<string, unknown>) =>
  logActivity(ctx, { category: "ORGANIZATION", action, description, target, metadata: metadata ?? null });

/** The API's subscription `state` for a stored status. */
const SUBSCRIPTION_STATE: Record<Subscription["status"], SubscriptionState> = {
  TRIALING: "TRIAL",
  ACTIVE: "ACTIVE",
  EXPIRED: "EXPIRED",
  PAST_DUE: "PAYMENT_FAILED",
  CANCELED: "CANCELLED",
  PAUSED: "PAUSED",
};

/* ── routes ─────────────────────────────────────────────────────────────── */

function routes(r: Router) {
  r.org.get(
    "/billing",
    (ctx): BillingOverview => ({
      subscription: subscriptionView(ctx.db, currentSubscription(ctx.db, ctx.organizationId)),
      provider: { ...PROVIDER },
      currency: billingCurrency(ctx.db, ctx.organizationId),
    }),
    { permission: "billing:read" },
  );

  r.org.get(
    "/billing/plans",
    (ctx): PlanCatalog => {
      const sub = currentSubscription(ctx.db, ctx.organizationId);
      const currency = billingCurrency(ctx.db, ctx.organizationId);
      return {
        currency,
        currentPlanId: sub.planKey,
        currentCycle: sub.billingCycle,
        plans: PLANS.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          rank: p.rank,
          monthlyPrice: p.prices[currency].monthly,
          yearlyPrice: p.prices[currency].yearly,
          limits: { ...p.limits },
          features: [...p.features],
          recommended: !!p.recommended,
          current: p.id === sub.planKey,
        })),
      };
    },
    { permission: "billing:read" },
  );

  /* subscription lifecycle: the state the dashboard lock reads, the gateway payment history, the public catalog */
  r.org.get(
    "/billing/subscription/current",
    (ctx): CurrentSubscription => {
      const sub = subscriptionView(ctx.db, currentSubscription(ctx.db, ctx.organizationId));
      const state = SUBSCRIPTION_STATE[sub.status];
      const usable = state === "TRIAL" || state === "ACTIVE" || sub.status === "PAST_DUE";
      const credits = usageSummary(ctx.db, ctx.organizationId).metrics.find((m) => m.key === "ai_credits");
      const allocated = credits?.limit ?? 0;
      const used = credits?.used ?? 0;
      return {
        subscription: {
          planId: sub.planId,
          planName: sub.planName,
          status: sub.status,
          state,
          usable,
          restriction: usable ? null : { code: "SUBSCRIPTION_REQUIRED", message: "This feature requires an active subscription. Please upgrade your plan." },
          trialEndDate: sub.trialEndsAt,
          trialDaysRemaining: sub.status === "TRIALING" && sub.trialEndsAt ? Math.max(0, Math.ceil((Date.parse(sub.trialEndsAt) - Date.now()) / DAY)) : null,
          nextBillingDate: sub.renewsAt,
          autoRenew: !sub.cancelAtPeriodEnd,
          currentPeriodEnd: sub.currentPeriodEnd,
        },
        credits: { allocated, used, remaining: Math.max(0, allocated - used), percentUsed: allocated ? Math.min(100, Math.round((used / allocated) * 100)) : 0, periodEnd: sub.currentPeriodEnd },
        gateway: { provider: PROVIDER.name, configured: PROVIDER.configured, razorpayKeyId: null },
      };
    },
    { permission: "billing:read" },
  );

  r.org.get(
    "/billing/subscription/payments",
    (ctx) => {
      const sub = subscriptionView(ctx.db, currentSubscription(ctx.db, ctx.organizationId));
      const rows = paymentsTable(ctx.db).filter((p) => p.organizationId === ctx.organizationId);
      const page = paginate(rows, ctx.query, { sorters: { createdAt: (p) => p.createdAt }, defaultSort: "createdAt", defaultOrder: "desc" });
      return {
        ...page,
        items: page.items.map((p): SubscriptionPayment => {
          const view = paymentView(ctx.db, p);
          return {
            id: view.id,
            timestamp: view.createdAt,
            planKey: sub.planId,
            planName: sub.planName,
            amount: view.amount,
            currency: view.currency,
            razorpayPaymentId: view.provider === "razorpay" ? view.providerRef : null,
            status: view.status,
            event: null,
            invoiceNumber: view.invoiceNumber,
            paymentMethod: view.methodLabel,
            failureReason: view.failureReason,
          };
        }),
      };
    },
    { permission: "billing:read" },
  );

  r.get(
    "/plans",
    (): PublicPlanCatalog => ({
      currency: "INR",
      plans: PLANS.map((p) => ({
        key: p.id,
        name: p.name,
        description: p.description,
        price: p.prices.INR.monthly,
        yearlyPrice: p.prices.INR.yearly,
        currency: "INR",
        trialDays: p.id === "free" ? 2 : 0,
        isTrial: p.id === "free",
        customPricing: p.id === "enterprise",
        monthlyCredits: p.limits.aiCredits ?? 0,
        voiceMinutes: p.limits.voiceMinutes ?? 0,
        maxUsers: p.limits.seats,
        maxAgents: null,
        maxDocuments: null,
        features: [...p.features],
        recommended: !!p.recommended,
      })),
    }),
    { public: true },
  );

  r.org.get(
    "/billing/plans/preview",
    (ctx): PlanQuote => {
      const { couponRow: _c, ...q } = quote(ctx.db, ctx.organizationId, qs.str(ctx.query, "planId"), qs.str(ctx.query, "billingCycle"), qs.str(ctx.query, "couponCode"));
      return q;
    },
    { permission: "billing:read" },
  );

  r.org.post(
    "/billing/subscription/change",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const q = quote(ctx.db, ctx.organizationId, b.planId, b.billingCycle, b.couponCode || undefined);
      if (q.blockers.length) throw conflict(q.blockers.map((x) => x.message).join(" "), q.blockers[0]!.code);
      const sub = currentSubscription(ctx.db, ctx.organizationId);
      const before = subAudit(sub);
      const previousPlan = sub.planKey;
      const unpaid = currentPeriodUnpaidInvoice(ctx.db, sub);
      if (unpaid) {
        const old = invoiceView(unpaid);
        unpaid.status = "VOID";
        unpaid.dueAt = null;
        logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Invoice", entityId: unpaid.id, oldValue: { ...old }, newValue: { ...invoiceView(unpaid) } });
      }
      if (q.couponRow) q.couponRow.redemptions += 1;
      const plan = getPlan(q.planId)!;
      Object.assign(sub, {
        planKey: plan.id,
        billingCycle: q.billingCycle,
        seats: plan.limits.seats ?? Math.max(1, activeMembers(ctx.db, ctx.organizationId)),
        status: "ACTIVE",
        currentPeriodStart: q.periodStart,
        currentPeriodEnd: q.periodEnd,
        cancelAtPeriodEnd: false,
        couponCode: q.couponRow?.code ?? (plan.id === "free" ? null : sub.couponCode),
        provider: PROVIDER.name,
      });
      ctx.org.planKey = plan.id;
      const invoice =
        q.price > 0
          ? issueInvoice(ctx.db, ctx.organizationId, { currency: q.currency, lineItems: q.lineItems, discount: q.discount, periodStart: q.periodStart, periodEnd: q.periodEnd })
          : null;
      if (invoice) logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Invoice", entityId: invoice.id, newValue: { ...invoiceView(invoice) } });
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Subscription", entityId: sub.id, oldValue: before, newValue: subAudit(sub) });
      log(ctx, "billing.subscription_updated", `Changed the plan from ${getPlan(previousPlan)?.name ?? previousPlan} to ${plan.name} (${q.billingCycle.toLowerCase()})`, { type: "subscription", id: sub.id }, {
        planKey: plan.id,
        previousPlanKey: previousPlan,
        direction: q.direction,
      });
      const { couponRow: _c, ...cleanQuote } = q;
      return { status: "applied" as const, checkout: null, quote: cleanQuote, subscription: subscriptionView(ctx.db, sub), invoice: invoice ? invoiceView(invoice) : null };
    },
    { permission: "billing:manage" },
  );

  // The manual provider has no hosted checkout; a stray return link just reports the current state.
  r.org.post(
    "/billing/checkout/confirm",
    (ctx) => {
      if (!/^[A-Za-z0-9_]{6,255}$/.test(String(ctx.body.sessionId ?? ""))) throw badRequest("sessionId must be a gateway checkout id");
      const sub = currentSubscription(ctx.db, ctx.organizationId);
      const latest = invoicesTable(ctx.db)
        .filter((i) => i.organizationId === ctx.organizationId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return { status: "already_applied" as const, subscription: subscriptionView(ctx.db, sub), invoice: latest ? invoiceView(latest) : null };
    },
    { permission: "billing:manage" },
  );

  r.org.post(
    "/billing/subscription/cancel",
    (ctx) => {
      const sub = currentSubscription(ctx.db, ctx.organizationId);
      if (sub.planKey === "free") throw badRequest("The Free plan has nothing to cancel", "CANNOT_CANCEL_FREE_PLAN");
      if (sub.cancelAtPeriodEnd) throw conflict("The subscription is already set to end with this period", "ALREADY_CANCELED");
      const before = subAudit(sub);
      sub.cancelAtPeriodEnd = true;
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Subscription", entityId: sub.id, oldValue: before, newValue: subAudit(sub) });
      log(ctx, "billing.subscription_canceled", `Canceled the ${getPlan(sub.planKey)!.name} plan at the end of the period (${fmtDay(sub.currentPeriodEnd)})`, { type: "subscription", id: sub.id });
      return subscriptionView(ctx.db, sub);
    },
    { permission: "billing:manage" },
  );

  r.org.post(
    "/billing/subscription/resume",
    (ctx) => {
      const sub = currentSubscription(ctx.db, ctx.organizationId);
      if (!sub.cancelAtPeriodEnd) throw conflict("The subscription is not scheduled to cancel", "NOT_CANCELED");
      const before = subAudit(sub);
      sub.cancelAtPeriodEnd = false;
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Subscription", entityId: sub.id, oldValue: before, newValue: subAudit(sub) });
      log(ctx, "billing.subscription_resumed", `Resumed the ${getPlan(sub.planKey)!.name} plan`, { type: "subscription", id: sub.id });
      return subscriptionView(ctx.db, sub);
    },
    { permission: "billing:manage" },
  );

  r.org.post(
    "/billing/coupons/validate",
    (ctx) => {
      const sub = currentSubscription(ctx.db, ctx.organizationId);
      const currency = billingCurrency(ctx.db, ctx.organizationId);
      const plan = requirePlan(ctx.body.planId ?? sub.planKey);
      const c = checkCoupon(ctx.db, ctx.body.code, plan.id, currency);
      const cycle = ctx.body.billingCycle === "YEARLY" || ctx.body.billingCycle === "MONTHLY" ? (ctx.body.billingCycle as BillingCycle) : sub.billingCycle;
      const price = planPrice(plan, currency, cycle);
      const discount = discountFor(c, price);
      return { valid: true, coupon: couponView(c), planId: plan.id, currency, price, discount, total: price - discount };
    },
    { permission: "billing:read" },
  );

  r.org.post(
    "/billing/coupons/apply",
    (ctx) => {
      const sub = currentSubscription(ctx.db, ctx.organizationId);
      if (sub.planKey === "free") throw badRequest("Coupons apply to paid plans. Choose a plan first.", "COUPON_NOT_APPLICABLE");
      const c = checkCoupon(ctx.db, ctx.body.code, sub.planKey, billingCurrency(ctx.db, ctx.organizationId));
      if (sub.couponCode === c.code) throw conflict("This coupon is already applied", "COUPON_ALREADY_APPLIED");
      const before = subAudit(sub);
      c.redemptions += 1;
      sub.couponCode = c.code;
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Subscription", entityId: sub.id, oldValue: before, newValue: subAudit(sub) });
      log(ctx, "billing.coupon_applied", `Applied coupon ${c.code}`, { type: "subscription", id: sub.id }, { code: c.code });
      return { subscription: subscriptionView(ctx.db, sub), coupon: couponView(c) };
    },
    { permission: "billing:manage" },
  );

  r.org.get("/billing/usage", (ctx) => usageSummary(ctx.db, ctx.organizationId), { permission: "billing:read" });

  /* billing details */
  r.org.get("/billing/account", (ctx) => accountView(ctx.db, ctx.organizationId), { permission: "billing:read" });

  r.org.put(
    "/billing/account",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const row = accountOf(ctx.db, ctx.organizationId);
      const before = accountView(ctx.db, ctx.organizationId);
      const text = (k: string, max: number) => {
        if (b[k] === undefined) return;
        const v = b[k] === null ? null : String(b[k]).trim() || null;
        if (v && v.length > max) throw badRequest(`${k} must be ${max} characters or fewer`, "VALIDATION_FAILED", { field: k });
        (row as Record<string, unknown>)[k] = v;
      };
      if (b.billingEmail !== undefined && b.billingEmail !== null && b.billingEmail !== "" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.billingEmail))) {
        throw badRequest("billingEmail must be an email", "VALIDATION_FAILED", { field: "billingEmail" });
      }
      if (b.taxId && !/^[A-Za-z0-9 .\-/]+$/.test(String(b.taxId))) throw badRequest("taxId may contain letters, digits, spaces, . - /", "VALIDATION_FAILED", { field: "taxId" });
      if (b.country && !/^[A-Za-z]{2}$/.test(String(b.country))) throw badRequest("country must be a 2-letter code", "VALIDATION_FAILED", { field: "country" });
      if (b.currency !== undefined && b.currency !== null) {
        const c = String(b.currency).toUpperCase();
        if (c !== "USD" && c !== "INR") throw badRequest("currency must be USD or INR", "VALIDATION_FAILED", { field: "currency" });
        row.currency = c;
      }
      if (typeof b.billingEmail === "string") b.billingEmail = b.billingEmail.trim().toLowerCase();
      text("billingEmail", 254);
      text("companyName", 200);
      text("taxId", 50);
      text("addressLine1", 200);
      text("addressLine2", 200);
      text("city", 100);
      text("region", 100);
      text("postalCode", 20);
      if (b.country !== undefined) row.country = b.country ? String(b.country).toUpperCase() : null;
      row.updatedAt = nowIso();
      const after = accountView(ctx.db, ctx.organizationId);
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "BillingAccount", entityId: ctx.organizationId, oldValue: { ...before }, newValue: { ...after } });
      log(ctx, "billing.account_updated", "Updated billing details", { type: "billing_account", id: ctx.organizationId });
      return after;
    },
    { permission: "billing:manage" },
  );

  /* invoices */
  const requireInvoice = (ctx: OrgContext) => {
    const inv = invoicesTable(ctx.db).find((i) => i.id === ctx.params.id && i.organizationId === ctx.organizationId);
    if (!inv) throw notFound("Invoice", "INVOICE_NOT_FOUND");
    return inv;
  };

  r.org.get(
    "/billing/invoices",
    (ctx) => {
      currentSubscription(ctx.db, ctx.organizationId); // issues renewals that are due
      const statuses = qs.list(ctx.query, "status");
      const search = qs.str(ctx.query, "search")?.toUpperCase();
      const rows = invoicesTable(ctx.db).filter(
        (i) => i.organizationId === ctx.organizationId && (!statuses.length || statuses.includes(i.status)) && (!search || i.number.includes(search)),
      );
      const page = paginate(rows, ctx.query, {
        sorters: { createdAt: (i) => i.createdAt, total: (i) => i.total, number: (i) => i.number, dueAt: (i) => i.dueAt },
        defaultSort: "createdAt",
        defaultOrder: "desc",
      });
      return { ...page, items: page.items.map(invoiceView) };
    },
    { permission: "billing:read" },
  );

  r.org.get("/billing/invoices/:id", (ctx) => invoiceDetail(ctx.db, requireInvoice(ctx)), { permission: "billing:read" });

  r.org.get(
    "/billing/invoices/:id/download",
    (ctx) => {
      const inv = invoiceDetail(ctx.db, requireInvoice(ctx));
      const format = qs.str(ctx.query, "format") ?? "html";
      if (format !== "html" && format !== "csv") throw badRequest("format must be html or csv");
      const m = (n: number) => money(n, inv.currency);
      if (format === "csv") {
        const dec = (n: number) => (n / 100).toFixed(2);
        const rows: (string | number)[][] = [
          ...inv.lineItems.map((l) => [l.description, l.quantity, dec(l.unitAmount), dec(l.amount)]),
          ["Subtotal", "", "", dec(inv.subtotal)],
          ["Discount", "", "", dec(inv.discount)],
          ["Tax", "", "", dec(inv.tax)],
          ["Total", "", "", dec(inv.total)],
        ];
        const csv = [["Description", "Quantity", `Unit price (${inv.currency})`, `Amount (${inv.currency})`], ...rows]
          .map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : String(c))).join(","))
          .join("\n");
        return file(`${inv.number}.csv`, csv, "text/csv");
      }
      const acc = accountView(ctx.db, ctx.organizationId);
      const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
      const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
      const billTo = [
        acc.companyName ?? ctx.org.name,
        acc.addressLine1,
        acc.addressLine2,
        [acc.city, acc.region, acc.postalCode].filter(Boolean).join(", "),
        acc.country,
        acc.taxId ? `GSTIN / Tax ID: ${acc.taxId}` : null,
        acc.billingEmail,
      ].filter((v): v is string => !!v);
      const lines = inv.lineItems.map((l) => `<tr><td>${esc(l.description)}</td><td class="n">${l.quantity}</td><td class="n">${m(l.unitAmount)}</td><td class="n">${m(l.amount)}</td></tr>`).join("");
      const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(inv.number)}</title>
<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;max-width:760px;margin:40px auto;padding:0 24px}h1{font-size:22px;margin:0}.muted{color:#64748b}table{width:100%;border-collapse:collapse;margin-top:24px}th,td{padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:left;font-size:14px}.n{text-align:right}.tot td{border:0;padding:4px 8px}.grand td{font-weight:700;font-size:16px}.badge{display:inline-block;padding:2px 10px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;font-weight:600}header{display:flex;justify-content:space-between;gap:24px}</style></head><body>
<header><div><h1><img alt="GAVOX AI" width="170" src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjM0NCAxNjUgMjQ3NSA1NjAiIHJvbGU9ImltZyIgYXJpYS1sYWJlbD0iR0FWT1ggQUkiPgo8ZGVmcz4KICA8bGluZWFyR3JhZGllbnQgaWQ9Im5hdnkiIHgyPSIwLjI1IiB5Mj0iMSI+PHN0b3Agc3RvcC1jb2xvcj0iIzAwMjQ2MiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzAwMGUzNiIvPjwvbGluZWFyR3JhZGllbnQ+CiAgPGxpbmVhckdyYWRpZW50IGlkPSJibHVlIiB4Mj0iMCIgeTI9IjEiPjxzdG9wIHN0b3AtY29sb3I9IiMwMGJhZmYiLz48c3RvcCBvZmZzZXQ9Ii41MiIgc3RvcC1jb2xvcj0iIzAwNjZmZiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzAwMzFkOCIvPjwvbGluZWFyR3JhZGllbnQ+CiAgPGxpbmVhckdyYWRpZW50IGlkPSJhcmMiIHgyPSIuOTUiIHkyPSIuMzUiPjxzdG9wIHN0b3AtY29sb3I9IiMwMDI4ZGUiLz48c3RvcCBvZmZzZXQ9Ii41MiIgc3RvcC1jb2xvcj0iIzAwOGFmZiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzAwZDlmZiIvPjwvbGluZWFyR3JhZGllbnQ+CiAgPGxpbmVhckdyYWRpZW50IGlkPSJjdXAiIHgyPSIuMzIiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjMDA2NmZmIi8+PHN0b3Agb2Zmc2V0PSIuMTciIHN0b3AtY29sb3I9IiMwMDQ2YWMiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMwMDEwM2UiLz48L2xpbmVhckdyYWRpZW50Pgo8L2RlZnM+CjxnIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+CiAgPHBhdGggc3Ryb2tlPSJ1cmwoI25hdnkpIiBzdHJva2Utd2lkdGg9IjI3IiBkPSJNNDA2IDQxOWEyMjIgMjE4IDAgMCAxIDQ0NCAwTTg0MSA1MzFRNzkwIDY4MiA2NjEgNjc5Ii8+CiAgPHBhdGggc3Ryb2tlPSJ1cmwoI2N1cCkiIHN0cm9rZS13aWR0aD0iNDQiIGQ9Ik00NzggMjczUTYyNyAxNDIgNzc4IDI3MSIvPgogIDxwYXRoIGZpbGw9InVybCgjY3VwKSIgZD0iTTQ0MyA0MjFDNDQzIDM3MCAzNTIgMzkzIDM1MiA0NTFWNTAwQzM1MiA1NjQgNDQzIDU4NCA0NDMgNTM0WiBNODEyIDQyMUM4MTIgMzcwIDkwMyAzOTMgOTAzIDQ1MVY1MDBDOTAzIDU2NCA4MTIgNTg0IDgxMiA1MzRaIi8+CiAgPHJlY3QgeD0iNTc0IiB5PSI2NDciIHdpZHRoPSIxMTciIGhlaWdodD0iNjMiIHJ4PSIzMSIgZmlsbD0idXJsKCNjdXApIi8+CiAgPHBhdGggZmlsbD0idXJsKCNhcmMpIiBkPSJNNzY4IDMzOUExNzggMTc4IDAgMSAwIDYzMCA2MzBMNjMwIDU3MUExMjIgMTIyIDAgMSAxIDcyNyAzNzhaIi8+CiAgPHBhdGggZmlsbD0idXJsKCNibHVlKSIgZD0iTTQ1MCA0NTFDNDU1IDU4NiA2ODIgNjI1IDc1MSA0OTFINzI1VjQzN0g4MDFWNTUyUTc4MSA1OTIgNzUxIDYxM1Y1NzVDNjQzIDY4NCA0NTAgNjIyIDQ1MCA0NTFaIi8+CiAgPHBhdGggc3Ryb2tlPSIjMDAxYjU0IiBzdHJva2Utd2lkdGg9IjIxIiBkPSJNNTYwIDQyOVY0NzdNNTkyIDQwOVY0OThNNjYxIDQwOVY0OThNNjk0IDQyOVY0NzciLz4KICA8cGF0aCBzdHJva2U9IiMwMGQ5ZmYiIHN0cm9rZS13aWR0aD0iMjMiIGQ9Ik02MjcgMzgxVjUyMSIvPgo8L2c+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoODQ1IC05NTUpIHNjYWxlKDEuNjgpIj48ZyBmaWxsPSJ1cmwoI25hdnkpIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPgogIDxwYXRoIGQ9Ik0yNjAgNzg3QTkwIDkwIDAgMSAwIDI3MCA4MjFIMTgzVjg1NEgyMjlBNTEgNTMgMCAxIDEgMjI3IDgwNVoiLz4KICA8cGF0aCBkPSJNMjYxIDkyMkwzMzIgNzQ5SDM3NEw0NDcgOTIySDQwNUwzOTAgODg2SDMxNkwzMDIgOTIyWk0zMjkgODUySDM3N0wzNTMgNzk0WiIvPgogIDxwYXRoIGQ9Ik00MTEgNzQ5SDQ1M0w0OTQgODY1TDUzNiA3NDlINTc3TDUxMSA5MjJINDc0WiIvPgogIDxwYXRoIGQ9Ik01NzEgODM1YTg5IDkwIDAgMSAwIDE3OCAwYTg5IDkwIDAgMSAwLTE3OCAwTTYxMCA4MzVhNTAgNTQgMCAxIDAgMTAwIDBhNTAgNTQgMCAxIDAtMTAwIDAiLz4KICA8cGF0aCBkPSJNNzQwIDc0OUg3ODdMODIxIDgwMEw4NTUgNzQ5SDkwMEw4NDMgODMxTDkwNSA5MjJIODU5TDgyMCA4NjRMNzgyIDkyMkg3MzhMNzk5IDgzMloiLz4KICA8cGF0aCBmaWxsPSJ1cmwoI2JsdWUpIiBkPSJNOTMyIDkyMkwxMDA0IDc0OUgxMDQ3TDExMTggOTIySDEwNzdMMTA2MiA4ODdIOTg5TDk3MyA5MjJaTTEwMDEgODU0SDEwNTBMMTAyNiA3OTVaTTExMjMgNzQ5SDExNjRWOTIySDExMjNaIi8+CjwvZz48L2c+Cjwvc3ZnPg=="></h1><p class="muted">${inv.status === "PAID" ? "Receipt" : "Invoice"} ${esc(inv.number)}<br>Demo document — not a tax invoice</p></div>
<div style="text-align:right"><span class="badge">${esc(inv.status)}</span><p class="muted">Issued ${day(inv.createdAt)}${inv.dueAt ? `<br>Due ${day(inv.dueAt)}` : ""}${inv.paidAt ? `<br>Paid ${day(inv.paidAt)}` : ""}</p></div></header>
<p><strong>Billed to</strong><br>${billTo.map(esc).join("<br>")}</p>
<p class="muted">Service period ${day(inv.periodStart)} – ${day(inv.periodEnd)}</p>
<table><thead><tr><th>Description</th><th class="n">Qty</th><th class="n">Unit price</th><th class="n">Amount</th></tr></thead><tbody>${lines}</tbody></table>
<table class="tot"><tbody>
<tr><td class="n">Subtotal</td><td class="n" style="width:140px">${m(inv.subtotal)}</td></tr>
<tr><td class="n">Discount</td><td class="n">−${m(inv.discount)}</td></tr>
<tr><td class="n">Tax</td><td class="n">${m(inv.tax)}</td></tr>
<tr class="grand"><td class="n">Total (${esc(inv.currency)})</td><td class="n">${m(inv.total)}</td></tr>
</tbody></table></body></html>`;
      return file(`${inv.number}.html`, html, "text/html");
    },
    { permission: "billing:read" },
  );

  r.org.post(
    "/billing/invoices/:id/pay",
    (ctx) => {
      const inv = requireInvoice(ctx);
      if (inv.status !== "OPEN") throw conflict(`Invoice ${inv.number} is ${inv.status.toLowerCase()}, not open`, "INVOICE_NOT_OPEN");
      const methods = methodsTable(ctx.db).filter((m) => m.organizationId === ctx.organizationId);
      const methodId = ctx.body.paymentMethodId as string | undefined;
      const method = methodId ? methods.find((m) => m.id === methodId) : methods.find((m) => m.isDefault);
      if (methodId && !method) throw notFound("Payment method", "PAYMENT_METHOD_NOT_FOUND");
      const reference = ctx.body.reference ? String(ctx.body.reference).trim().slice(0, 120) : null;
      const now = nowIso();
      const payment: PaymentRow = {
        id: uid("pay"),
        organizationId: ctx.organizationId,
        invoiceId: inv.id,
        amount: inv.total,
        currency: inv.currency,
        status: "SUCCEEDED",
        methodLabel: method ? methodLabel(method) : "Bank transfer",
        provider: "manual",
        providerRef: reference,
        failureReason: null,
        createdAt: now,
      };
      paymentsTable(ctx.db).push(payment);
      const before = invoiceView(inv);
      inv.status = "PAID";
      inv.paidAt = now;
      inv.dueAt = inv.dueAt ?? null;
      currentSubscription(ctx.db, ctx.organizationId); // PAST_DUE → ACTIVE once settled
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "Payment", entityId: payment.id, newValue: { ...paymentView(ctx.db, payment) } });
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "Invoice", entityId: inv.id, oldValue: { ...before }, newValue: { ...invoiceView(inv) } });
      log(ctx, "billing.invoice_paid", `Recorded payment of ${money(inv.total, inv.currency)} for invoice ${inv.number}`, { type: "invoice", id: inv.id });
      return invoiceDetail(ctx.db, inv);
    },
    { permission: "billing:manage" },
  );

  r.org.get(
    "/billing/payments",
    (ctx) => {
      const search = qs.str(ctx.query, "search");
      const statuses = qs.list(ctx.query, "status");
      const rows = paymentsTable(ctx.db).filter(
        (p) => p.organizationId === ctx.organizationId && (!statuses.length || statuses.includes(p.status)) && (!search || (p.providerRef ?? "").includes(search) || matchesSearch(search, p.methodLabel)),
      );
      const page = paginate(rows, ctx.query, { sorters: { createdAt: (p) => p.createdAt, amount: (p) => p.amount }, defaultSort: "createdAt", defaultOrder: "desc" });
      return { ...page, items: page.items.map((p) => paymentView(ctx.db, p)) };
    },
    { permission: "billing:read" },
  );

  /* payment methods */
  const listMethods = (ctx: OrgContext) => ({
    items: methodsTable(ctx.db)
      .filter((m) => m.organizationId === ctx.organizationId)
      .sort((a, b) => Number(b.isDefault) - Number(a.isDefault) || b.createdAt.localeCompare(a.createdAt))
      .map(methodView),
  });
  const requireMethod = (ctx: OrgContext) => {
    const m = methodsTable(ctx.db).find((x) => x.id === ctx.params.id && x.organizationId === ctx.organizationId);
    if (!m) throw notFound("Payment method", "PAYMENT_METHOD_NOT_FOUND");
    return m;
  };

  r.org.get("/billing/payment-methods", listMethods, { permission: "billing:read" });

  r.org.post(
    "/billing/payment-methods",
    (ctx) => {
      const b = ctx.body as Record<string, unknown>;
      const type = b.type as PaymentMethodType;
      if (!["card", "upi", "bank_account"].includes(type)) throw badRequest("type must be card, upi or bank_account");
      const providerRef = String(b.providerRef ?? "").trim();
      if (!/^[A-Za-z0-9_\-.:@]{3,255}$/.test(providerRef)) throw badRequest("providerRef must be a gateway token", "VALIDATION_FAILED", { field: "providerRef" });
      const last4 = b.last4 ? String(b.last4) : null;
      if (last4 && !/^\d{4}$/.test(last4)) throw badRequest("last4 must be 4 digits", "VALIDATION_FAILED", { field: "last4" });
      const expMonth = b.expMonth ? Number(b.expMonth) : null;
      const expYear = b.expYear ? Number(b.expYear) : null;
      if (type === "card" && (!last4 || !expMonth || !expYear)) throw badRequest("Cards need last4, expMonth and expYear", "CARD_DETAILS_REQUIRED");
      if (expMonth !== null && !(expMonth >= 1 && expMonth <= 12)) throw badRequest("expMonth must be 1-12", "VALIDATION_FAILED", { field: "expMonth" });
      if (expYear && expMonth) {
        const now = new Date();
        if (expYear < now.getUTCFullYear() || (expYear === now.getUTCFullYear() && expMonth < now.getUTCMonth() + 1)) throw badRequest("This card has expired", "CARD_EXPIRED");
      }
      const mine = methodsTable(ctx.db).filter((m) => m.organizationId === ctx.organizationId);
      const makeDefault = mine.length === 0 || b.makeDefault === true;
      if (makeDefault) mine.forEach((m) => (m.isDefault = false));
      const row: PaymentMethodRow = {
        id: uid("pm"),
        organizationId: ctx.organizationId,
        type,
        brand: b.brand ? String(b.brand).trim().toLowerCase() || null : null,
        last4,
        expMonth,
        expYear,
        holderName: b.holderName ? String(b.holderName).trim() || null : null,
        isDefault: makeDefault,
        provider: PROVIDER.name,
        providerRef,
        createdAt: nowIso(),
      };
      methodsTable(ctx.db).push(row);
      const view = methodView(row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "PaymentMethod", entityId: row.id, newValue: { ...view } });
      log(ctx, "billing.payment_method_added", `Added payment method ${view.label}`, { type: "payment_method", id: row.id });
      return view;
    },
    { permission: "billing:manage" },
  );

  r.org.post(
    "/billing/payment-methods/:id/default",
    (ctx) => {
      const m = requireMethod(ctx);
      if (!m.isDefault) {
        const before = methodView(m);
        methodsTable(ctx.db)
          .filter((x) => x.organizationId === ctx.organizationId)
          .forEach((x) => (x.isDefault = false));
        m.isDefault = true;
        logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "PaymentMethod", entityId: m.id, oldValue: { ...before }, newValue: { ...methodView(m) } });
        log(ctx, "billing.payment_method_default", `Made ${methodLabel(m)} the default payment method`, { type: "payment_method", id: m.id });
      }
      // The frontend expects the method back (the API returns the refreshed list; both carry the label).
      return { ...methodView(m), items: listMethods(ctx).items };
    },
    { permission: "billing:manage" },
  );

  r.org.delete(
    "/billing/payment-methods/:id",
    (ctx) => {
      const m = requireMethod(ctx);
      const rows = methodsTable(ctx.db);
      rows.splice(rows.indexOf(m), 1);
      if (m.isDefault) {
        const next = rows.filter((x) => x.organizationId === ctx.organizationId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (next) next.isDefault = true;
      }
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "PaymentMethod", entityId: m.id, oldValue: { ...methodView(m) } });
      log(ctx, "billing.payment_method_removed", `Removed payment method ${methodLabel(m)}`, { type: "payment_method", id: m.id });
      return { success: true };
    },
    { permission: "billing:manage" },
  );
}

/* ── seed ───────────────────────────────────────────────────────────────── */

const mockModule: MockModule = {
  name: "billing",
  seed: (db) => {
    const org = DEMO_ORG_ID;
    const now = new Date();

    couponsTable(db).push(
      ...data.coupons.map(({ validDaysFromNow, ...c }) => ({ ...c, validUntil: validDaysFromNow === null ? null : daysFromNow(validDaysFromNow) })),
    );

    const { updatedDaysAgo, currency, ...account } = data.account;
    Object.assign(accountOf(db, org), { ...account, currency: currency as BillingCurrency, updatedAt: daysAgo(updatedDaysAgo) });

    data.paymentMethods.forEach(({ expYearOffset, createdDaysAgo, ...m }) =>
      methodsTable(db).push({
        ...m,
        type: m.type as PaymentMethodType,
        organizationId: org,
        expYear: expYearOffset === null ? null : now.getUTCFullYear() + expYearOffset,
        provider: "manual",
        createdAt: daysAgo(createdDaysAgo),
      }),
    );

    // Business (growth) plan, monthly, period started 9 days ago; Starter before the upgrade 7 months ago.
    const start = daysAgo(9);
    const sub: SubscriptionRow = {
      id: "sub_waivenexa",
      organizationId: org,
      planKey: "growth",
      status: "ACTIVE",
      billingCycle: "MONTHLY",
      seats: 50,
      currentPeriodStart: start,
      currentPeriodEnd: addMonths(start, 1),
      cancelAtPeriodEnd: false,
      trialEndsAt: null,
      couponCode: null,
      provider: "manual",
    };
    (db as Record<string, unknown>).subscriptions = { [org]: sub };
    const o = db.organizations.find((x) => x.id === org);
    if (o) o.planKey = "growth";

    const starter = getPlan("starter")!;
    const business = getPlan("growth")!;
    const visa = "Visa •••• 4242";
    for (let i = 12; i >= 0; i--) {
      const ps = addMonths(start, -i);
      const pe = addMonths(start, -i + 1);
      const plan = i >= 8 ? starter : business;
      const price = plan.prices.INR.monthly;
      const upgrade = i === 7;
      const lineItems: InvoiceLine[] = [
        { description: `${plan.name} plan, monthly ${upgrade ? "" : "renewal "}(${fmtDay(ps)} – ${fmtDay(pe)})`.replace("  ", " "), quantity: 1, unitAmount: price, amount: price },
      ];
      if (upgrade) lineItems.push({ description: `Unused time on ${starter.name} plan`, quantity: 1, unitAmount: -45000, amount: -45000 });
      const subtotal = lineItems.reduce((t, l) => t + l.amount, 0);
      const inv = issueInvoice(db, org, {
        currency: "INR",
        lineItems,
        discount: upgrade ? Math.round(subtotal * 0.2) : 0,
        periodStart: ps,
        periodEnd: pe,
        paid: i > 0,
        at: ps,
      });
      if (i === 0) continue; // the current period's invoice is open (due in 5 days)
      const paidAt = new Date(new Date(ps).getTime() + (i === 4 ? 2 : 1) * DAY).toISOString();
      inv.paidAt = paidAt;
      const bank = i >= 10;
      if (i === 4) {
        paymentsTable(db).push({
          id: `pay_seed_${i}_failed`,
          organizationId: org,
          invoiceId: inv.id,
          amount: inv.total,
          currency: "INR",
          status: "FAILED",
          methodLabel: "Mastercard •••• 5454",
          provider: "manual",
          providerRef: `ch_demo_${String(9000 + i)}`,
          failureReason: "Card declined by the issuing bank (insufficient funds).",
          createdAt: new Date(new Date(ps).getTime() + DAY).toISOString(),
        });
      }
      paymentsTable(db).push({
        id: `pay_seed_${i}`,
        organizationId: org,
        invoiceId: inv.id,
        amount: inv.total,
        currency: "INR",
        status: "SUCCEEDED",
        methodLabel: bank ? "Bank account •••• 6789" : visa,
        provider: "manual",
        providerRef: bank ? `UTR${String(402118000000 + i * 7919)}` : `ch_demo_${String(1000 + i)}`,
        failureReason: null,
        createdAt: paidAt,
      });
    }

    // Stable ids for the seeded invoices (newest = inv_seed_00).
    invoicesTable(db)
      .filter((i) => i.organizationId === org)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .forEach((inv, i) => {
        const id = `inv_seed_${String(i).padStart(2, "0")}`;
        paymentsTable(db)
          .filter((p) => p.invoiceId === inv.id)
          .forEach((p) => (p.invoiceId = id));
        inv.id = id;
      });
    const open = invoicesTable(db).find((i) => i.id === "inv_seed_00");
    if (open) open.dueAt = daysFromNow(5);

    // Metered usage: this month and the five before.
    const usage = usageOf(db, org);
    usage[monthKey(now)] = { ...data.usage.current };
    for (const h of data.usage.history) {
      const { monthsAgo, ...totals } = h;
      usage[monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - monthsAgo, 1)))] = totals;
    }
  },
  routes,
};

export { mockModule as module };
