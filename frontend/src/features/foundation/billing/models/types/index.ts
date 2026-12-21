/** Billing shapes (mirror backend/src/modules/foundation/billing). Money is in minor units. */

export type PlanId = "free" | "starter" | "growth" | "enterprise";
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
  status: "TRIALING" | "TRIAL_ACTIVE" | "TRIAL_EXPIRED" | "CANCELLED" | "SUSPENDED" | "EXPIRED" | "ACTIVE" | "PAST_DUE" | "CANCELED";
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
  id: PlanId;
  name: string;
  description: string;
  rank: number;
  monthlyPrice: number;
  yearlyPrice: number;
  limits: PlanLimits;
  features: string[];
  recommended: boolean;
  current: boolean;
}

export interface PlanCatalog {
  approvalRequired?: boolean;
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

/** "$1,234.50" / "₹1,999.00" from minor units. */
export function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(minor / 100);
}
