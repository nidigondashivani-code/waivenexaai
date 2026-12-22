import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import { request } from "@/services/api/client";
import type {
  BillingAccount,
  BillingCycle,
  BillingOverview,
  ChangePlanResult,
  Coupon,
  CreditTransactionItem,
  CreditUsageReport,
  CreditWallet,
  CurrentSubscription,
  Invoice,
  InvoiceDetail,
  Payment,
  PaymentMethod,
  PaymentMethodType,
  PlanCatalog,
  PlanId,
  PlanQuote,
  PublicPlanCatalog,
  RazorpayCreateResult,
  Subscription,
  SubscriptionPayment,
  UsageSummary,
} from "@/features/foundation/billing/models/types";
import type { RazorpaySuccessResponse } from "@/features/foundation/billing/services/utils/razorpay-checkout";

const MODULE = "billing";

/** Data access for Billing: subscription, plans, usage, invoices, payments, payment methods, details. */
export function useBillingOverview() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "overview"), queryFn: () => api.get<BillingOverview>("/billing") });
}

/** The public plan catalog (`GET /plans`, no account needed): what the Subscription Required page offers. */
export function usePublicPlans() {
  return useQuery({ queryKey: ["public", "plans"], queryFn: () => request<PublicPlanCatalog>("/plans", { auth: false }), staleTime: 60_000 });
}

/**
 * The organization's subscription: its state, whether it is usable, credits and the gateway. Fetched
 * once and shared (the dashboard shell, the sidebar and the Subscription Required page read the same
 * cache entry); every billing mutation refreshes it. Only asked for by members who may read billing:
 * for everyone else, and whenever the request fails, the state is simply unknown.
 */
export function useSubscriptionStatus() {
  const { organizationId, api, permissions } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "subscription-current"),
    queryFn: () => api.get<CurrentSubscription>("/billing/subscription/current"),
    enabled: permissions.has("billing:read"),
    retry: false,
    refetchOnWindowFocus: true,
  });
}

/**
 * `locked` is true only when the API said so (`usable === false`). Not loaded, 403 for an employee,
 * a network failure: all "unknown", which is not locked. The API enforces the lock itself.
 */
export function useSubscriptionLock() {
  const { data, isLoading } = useSubscriptionStatus();
  return { locked: data?.subscription.usable === false, checking: isLoading, current: data ?? null };
}

/** Payment history of the organization's subscription (Razorpay payments, renewals, failures). */
export function useSubscriptionPayments(query: { page: number; pageSize: number }) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "subscription-payments", query),
    queryFn: async ({ signal }): Promise<Paginated<SubscriptionPayment>> => {
      const r = await api.get<Omit<Paginated<SubscriptionPayment>, "pageCount"> & { pageCount?: number }>("/billing/subscription/payments", query, { signal });
      return { ...r, pageCount: r.pageCount ?? Math.max(1, Math.ceil(r.total / (r.pageSize || query.pageSize))) };
    },
    placeholderData: keepPreviousData,
  });
}

export function usePlans() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "plans"), queryFn: () => api.get<PlanCatalog>("/billing/plans") });
}

export function usePlanPreview(input: { planId: PlanId; billingCycle: BillingCycle; couponCode?: string } | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "preview", input),
    queryFn: ({ signal }) => api.get<PlanQuote>("/billing/plans/preview", input ?? undefined, { signal }),
    enabled: !!input,
    retry: false,
    placeholderData: keepPreviousData,
  });
}

export function useUsage() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "usage"), queryFn: () => api.get<UsageSummary>("/billing/usage") });
}

export function useBillingAccount() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "account"), queryFn: () => api.get<BillingAccount>("/billing/account") });
}

export function useInvoices(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "invoices", query),
    queryFn: ({ signal }) => api.get<Paginated<Invoice>>("/billing/invoices", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useInvoice(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "invoice", id),
    queryFn: () => api.get<InvoiceDetail>(`/billing/invoices/${id}`),
    enabled: !!id,
  });
}

export function usePayments(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "payments", query),
    queryFn: ({ signal }) => api.get<Paginated<Payment>>("/billing/payments", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function usePaymentMethods() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "payment-methods"), queryFn: () => api.get<{ items: PaymentMethod[] }>("/billing/payment-methods") });
}

export interface PlanCapabilities {
  voiceCloningEnabled: boolean;
  whatsappEnabled: boolean;
  multipleAgentsEnabled: boolean;
  bulkCallingEnabled: boolean;
  automationEnabled: boolean;
  apiAccessEnabled: boolean;
}

export function usePlanCapabilities() {
  const { organizationId } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, "credits", "balance"),
    queryFn: () => request<{ capabilities?: PlanCapabilities }>("/credits/balance", { headers: { "x-organization-id": organizationId } }),
    enabled: !!organizationId,
    select: (d) => d.capabilities ?? null,
    staleTime: 15_000,
  });
}

export function useCreditBalance() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, "credits", "balance"), queryFn: () => api.get<CreditWallet>("/credits") });
}

export function useCreditUsage(range: "daily" | "weekly" | "monthly") {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, "credits", "usage", range), queryFn: () => api.get<CreditUsageReport>("/credits/usage", { range }) });
}

export function useCreditTransactions(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, "credits", "transactions", query),
    queryFn: ({ signal }) => api.get<Paginated<CreditTransactionItem>>("/credits/transactions", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export type BillingAccountInput = Partial<Omit<BillingAccount, "organizationId" | "updatedAt">>;
export type NewPaymentMethod = {
  type: PaymentMethodType;
  providerRef: string;
  brand?: string;
  last4?: string;
  expMonth?: number;
  expYear?: number;
  holderName?: string;
  makeDefault?: boolean;
};

export function useBillingMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    changePlan: useApiMutation<{ planId: PlanId; billingCycle: BillingCycle; couponCode?: string }, ChangePlanResult>({
      mutationFn: (body) => api.post("/billing/subscription/change", body),
      invalidate,
      onError: () => true,
    }),
    confirmCheckout: useApiMutation<string, { status: "applied" | "already_applied"; subscription: Subscription; invoice: Invoice | null }>({
      mutationFn: (sessionId) => api.post("/billing/checkout/confirm", { sessionId }),
      invalidate,
      onError: () => true,
    }),
    createSubscription: useApiMutation<{ planKey: string; billingCycle: BillingCycle }, RazorpayCreateResult>({
      mutationFn: (body) => api.post("/billing/subscription/create", body),
      invalidate: [...invalidate, qk(organizationId, "credits")],
      onError: () => true,
    }),
    createStripeCheckout: useApiMutation<{ planId: string; billingCycle: BillingCycle }, { success: boolean; checkoutUrl: string; sessionId: string }>({
      mutationFn: (body) => api.post("/billing/subscription/create-checkout", body),
      invalidate,
      onError: () => true,
    }),
    verifySubscription: useApiMutation<RazorpaySuccessResponse, { status: string; subscription: Subscription }>({
      mutationFn: (body) => api.post("/billing/subscription/verify", { ...body }),
      invalidate: [...invalidate, qk(organizationId, "credits")],
      success: (r) => `Subscription activated on ${r.subscription.planName}`,
      onError: () => true,
    }),
    cancel: useApiMutation<void, Subscription>({
      mutationFn: () => api.post("/billing/subscription/cancel"),
      invalidate,
      success: "Your subscription will end with the current period",
    }),
    resume: useApiMutation<void, Subscription>({
      mutationFn: () => api.post("/billing/subscription/resume"),
      invalidate,
      success: "Your subscription will renew as usual",
    }),
    applyCoupon: useApiMutation<string, { subscription: Subscription; coupon: Coupon }>({
      mutationFn: (code) => api.post("/billing/coupons/apply", { code }),
      invalidate,
      success: (r) => `Coupon ${r.coupon.code} applied`,
      onError: () => true,
    }),
    updateAccount: useApiMutation<BillingAccountInput, BillingAccount>({
      mutationFn: (body) => api.put("/billing/account", body),
      invalidate,
      success: "Billing details saved",
      onError: () => true,
    }),
    addPaymentMethod: useApiMutation<NewPaymentMethod, PaymentMethod>({
      mutationFn: (body) => api.post("/billing/payment-methods", body),
      invalidate,
      success: (m) => `${m.label} added`,
      onError: () => true,
    }),
    setDefaultPaymentMethod: useApiMutation<PaymentMethod, PaymentMethod>({
      mutationFn: (m) => api.post(`/billing/payment-methods/${m.id}/default`),
      invalidate,
      success: (m) => `${m.label} is now the default`,
    }),
    removePaymentMethod: useApiMutation<PaymentMethod, { success: boolean }>({
      mutationFn: (m) => api.delete(`/billing/payment-methods/${m.id}`),
      invalidate,
      success: (_r, m) => `${m.label} removed`,
    }),
    recordPayment: useApiMutation<{ invoice: Invoice; paymentMethodId?: string; reference?: string }, InvoiceDetail>({
      mutationFn: ({ invoice, ...body }) => api.post(`/billing/invoices/${invoice.id}/pay`, body),
      invalidate,
      success: (_r, v) => `Payment recorded for ${v.invoice.number}`,
      onError: () => true,
    }),
  };
}

/** Downloads an invoice as printable HTML or CSV. */
export function useInvoiceDownload() {
  const { api } = useOrg();
  return (invoice: Invoice, format: "html" | "csv") => api.download(`/billing/invoices/${invoice.id}/download`, `${invoice.number}.${format}`, { format });
}
