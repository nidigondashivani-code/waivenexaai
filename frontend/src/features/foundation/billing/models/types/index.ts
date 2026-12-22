/** Billing shapes (mirror backend/src/modules/foundation/billing). Money is in minor units. */

export type PlanId = "free" | "starter" | "professional" | "business" | "enterprise" | string;
export type BillingCycle = "MONTHLY" | "YEARLY";
export type BillingCurrency = "USD" | "INR";
export const BILLING_CURRENCIES: BillingCurrency[] = ["USD", "INR"];

export interface PlanLimits {
  seats: number | null;
  storageGb: number | null;
  aiCredits: number | null;
  voiceMinutes: number | null;
  whatsappMessages: number | null;
  apiCalls: number | null;
}

export interface Subscription {
  id: string;
  planId: PlanId;
  planName: string;
  status: "TRIALING" | "ACTIVE" | "EXPIRED" | "PAST_DUE" | "CANCELED" | "PAUSED";
  billingCycle: BillingCycle;
  seats: number;
  price: number;
  currency: BillingCurrency;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  renewsAt: string | null;
  cancelAtPeriodEnd: boolean;
  trialEndsAt: string | null;
  couponCode: string | null;
  provider: string;
  limits: PlanLimits;
}

export interface BillingOverview {
  subscription: Subscription;
  provider: { name: "manual" | "stripe" | "razorpay"; configured: boolean; hostedCheckout: boolean };
  currency: BillingCurrency;
}

export interface Plan {
  custom?: boolean;
  selectable?: boolean;
  id: PlanId;
  name: string;
  description: string;
  rank: number;
  monthlyPrice: number;
  yearlyPrice: number;
  limits: PlanLimits;
  features: string[];
  limitations?: string[];
  recommended: boolean;
  current: boolean;
}

export interface PlanCatalog {
  currency: BillingCurrency;
  currentPlanId: PlanId;
  currentCycle: BillingCycle;
  plans: Plan[];
}

export interface Coupon {
  code: string;
  description: string | null;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  validUntil: string | null;
  planIds: string[];
}

export interface InvoiceLine {
  description: string;
  quantity: number;
  unitAmount: number;
  amount: number;
}

export interface PlanQuote {
  planId: PlanId;
  planName: string;
  billingCycle: BillingCycle;
  currency: BillingCurrency;
  direction: "upgrade" | "downgrade" | "cycle_change" | "new";
  price: number;
  credit: number;
  lineItems: InvoiceLine[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  coupon: Coupon | null;
  periodStart: string;
  periodEnd: string;
  note: string;
  blockers: { code: string; message: string }[];
}

export interface ChangePlanResult {
  status: "applied" | "checkout_required";
  checkout: { provider: string; id: string; url: string; expiresAt: string | null } | null;
  quote: PlanQuote;
  subscription: Subscription | null;
  invoice: Invoice | null;
}

export interface UsageMetric {
  key: "seats" | "storage" | "ai_credits" | "voice_minutes" | "whatsapp_messages" | "api_calls" | string;
  label: string;
  unit: string;
  used: number;
  limit: number | null;
  percent: number | null;
  exceeded: boolean;
}

export interface UsageSummary {
  planId: PlanId;
  planName: string;
  periodStart: string;
  periodEnd: string;
  metrics: UsageMetric[];
}

export type InvoiceStatus = "DRAFT" | "OPEN" | "PAID" | "VOID" | "UNCOLLECTIBLE";

export interface Invoice {
  id: string;
  number: string;
  status: InvoiceStatus;
  currency: string;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  periodStart: string;
  periodEnd: string;
  dueAt: string | null;
  paidAt: string | null;
  createdAt: string;
}

export interface Payment {
  id: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  amount: number;
  currency: string;
  status: string;
  methodLabel: string | null;
  provider: string;
  providerRef: string | null;
  failureReason: string | null;
  createdAt: string;
}

export interface InvoiceDetail extends Invoice {
  lineItems: InvoiceLine[];
  payments: Payment[];
}

export type PaymentMethodType = "card" | "upi" | "bank_account";

export interface PaymentMethod {
  id: string;
  type: PaymentMethodType;
  brand: string | null;
  last4: string | null;
  expMonth: number | null;
  expYear: number | null;
  holderName: string | null;
  isDefault: boolean;
  provider: string;
  label: string;
  expired: boolean;
  createdAt: string;
}

export interface BillingAccount {
  organizationId: string;
  billingEmail: string | null;
  companyName: string | null;
  taxId: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  country: string | null;
  currency: BillingCurrency;
  updatedAt: string | null;
}

export interface CreditWallet {
  planKey: string;
  allocatedCredits: number;
  purchasedCredits: number;
  usedCredits: number;
  remainingCredits: number;
  expiredCredits: number;
  percentUsed: number;
  periodStart: string;
  periodEnd: string;
}

export interface CreditUsageReport {
  range: "daily" | "weekly" | "monthly";
  totalCredits: number;
  byFeature: { feature: string; label: string; credits: number }[];
}

export interface CreditTransactionItem {
  id: string;
  kind: "ALLOCATION" | "USAGE" | "PURCHASE" | "EXPIRY" | "ADJUSTMENT";
  feature: string;
  credits: number;
  createdAt: string;
}

export interface RazorpayCreateResult {
  status: "trial_active" | "checkout_required" | "applied";
  checkout: {
    provider: "razorpay";
    keyId: string;
    subscriptionId: string;
    planKey: string;
    planName: string;
    billingCycle: BillingCycle;
    amount: number;
    currency: string;
    name: string;
    description: string;
    prefill?: { email?: string | null; name?: string | null };
  } | null;
  subscription: Subscription | null;
}

/* ── Subscription lifecycle (backend /billing/subscription/*, public /plans) ─── */

export type SubscriptionState = "TRIAL" | "ACTIVE" | "EXPIRED" | "PAYMENT_PENDING" | "PAYMENT_FAILED" | "CANCELLED" | "PAUSED";

/** `GET /billing/subscription/current`: the plan, whether it may be used, credits and the gateway. */
export interface CurrentSubscription {
  subscription: {
    planId: PlanId;
    planName: string;
    status: string;
    state: SubscriptionState;
    /** False when the organization is locked: premium APIs answer 402 until a paid plan is active. */
    usable: boolean;
    restriction: { code: string; message: string } | null;
    trialEndDate: string | null;
    trialDaysRemaining: number | null;
    nextBillingDate: string | null;
    autoRenew: boolean;
    currentPeriodEnd?: string | null;
  };
  credits: { allocated: number; used: number; remaining: number; percentUsed: number; periodEnd: string | null };
  gateway: { provider: string; configured: boolean; razorpayKeyId: string | null };
}

/** One plan of the public catalog (`GET /plans`). Prices are in minor units. */
export interface PublicPlan {
  key: string;
  name: string;
  description: string | null;
  price: number;
  yearlyPrice: number;
  currency: string;
  trialDays: number;
  isTrial: boolean;
  customPricing: boolean;
  monthlyCredits: number;
  voiceMinutes: number;
  maxUsers: number | null;
  maxAgents: number | null;
  maxDocuments: number | null;
  features: string[];
  recommended: boolean;
}

export interface PublicPlanCatalog {
  currency: string;
  plans: PublicPlan[];
}

/** One row of `GET /billing/subscription/payments`. `amount` is in minor units. */
export interface SubscriptionPayment {
  id: string;
  timestamp: string;
  planKey: string | null;
  planName: string | null;
  amount: number;
  currency: string;
  razorpayPaymentId: string | null;
  status: string;
  event: string | null;
  invoiceNumber: string | null;
  paymentMethod: string | null;
  failureReason: string | null;
}

/** Why the dashboard is locked, in the words of the Subscription Required page. */
export function lockHeading(sub: Pick<CurrentSubscription["subscription"], "state"> & { isTrial: boolean; trialDays?: number | null }): string {
  if (sub.isTrial && (sub.state === "EXPIRED" || sub.state === "TRIAL")) return `Your ${sub.trialDays && sub.trialDays > 0 ? sub.trialDays : 2}-day Free Trial has ended.`;
  switch (sub.state) {
    case "PAUSED":
      return "Your subscription is paused.";
    case "EXPIRED":
    case "CANCELLED":
      return "Your subscription has ended.";
    case "PAYMENT_FAILED":
      return "Your last payment failed.";
    case "PAYMENT_PENDING":
      return "Your payment is pending.";
    default:
      return "Your subscription is not active.";
  }
}

/** "$1,234.50" / "₹1,999.00" from minor units. */
export function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minor / 100);
}
