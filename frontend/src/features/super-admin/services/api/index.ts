import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { request } from "@/services/api/client";

export interface AdminDashboardResponse {
  stats: {
    totalOrganizations: number;
    activeOrganizations: number;
    totalUsers: number;
    activeSubscriptions: number;
    trialUsers: number;
    monthlyRevenue: number;
    aiCreditsConsumed: number;
    aiRequestsProcessed: number;
    aiCallsProcessed: number;
    voiceAgents: number;
    activeAgents: number;
  };
  analytics: {
    revenue: { daily: number; monthly: number; yearly: number; total?: number };
    subscriptionsByStatus: Record<string, number>;
    failedPayments: number;
    recentPayments: {
      id: string;
      organization?: { name: string };
      provider: string;
      eventType: string;
      amount: number;
      currency: string;
      status: string;
      createdAt: string;
    }[];
    voice: { totalVoices?: number; voiceClones?: number; totalAgents: number; activeAgents: number; totalCalls: number; totalMinutes: number };
    /** Platform-wide AI usage. Absent on a backend older than this field. */
    ai?: {
      periodStart: string;
      creditsConsumed: number;
      requests: number;
      creditsConsumedAllTime: number;
      requestsAllTime: number;
      creditsAllocated: number;
      creditsRemaining: number;
      callsThisMonth: number;
      callMinutesThisMonth: number;
      byFeature: { feature: string; credits: number; requests: number }[];
      topOrganizations: { organizationId: string; name: string; credits: number; requests: number }[];
    };
  };
}

export interface AdminOrgRow {
  id: string;
  name: string;
  slug: string;
  ownerName: string;
  ownerEmail: string;
  email: string;
  plan: string;
  planKey: string;
  subscriptionStatus: string;
  status: string;
  credits: number;
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  totalUsers: number;
  aiAgents: number;
  members: number;
  createdAt: string;
}

export interface AdminOrgDetail {
  organization: { id: string; name: string; slug: string; website?: string | null; country?: string | null; status: string; createdAt: string };
  owner: { id: string; name: string | null; email: string; phone?: string | null; createdAt: string; lastLoginAt?: string | null } | null;
  employees: { id: string; name: string | null; email: string; role: string; status: string; lastActivity?: string | null; createdAt: string }[];
  subscription: {
    planKey: string;
    planName: string;
    status: string;
    startDate: string;
    expiryDate: string;
    nextBillingDate: string;
    stripeCustomerId?: string | null;
    stripeSubscriptionId?: string | null;
  } | null;
  credits: {
    totalCredits: number;
    usedCredits: number;
    remainingCredits: number;
    monthlyAllocation: number;
    transactions: { id: string; feature: string; kind: string; amount: number; createdAt: string }[];
  } | null;
  aiUsage: { credits: number; requests: number; calls: number; voiceMinutes: number; daily: number; weekly: number; monthly: number };
  agentsCreated: number;
  leadsGenerated: number;
  paymentHistory: { id: string; eventType: string; amount: number; currency: string; status: string; createdAt: string }[];
}

export interface AdminUserRow {
  id: string;
  name: string | null;
  email: string;
  role: string;
  organization: string;
  status: string;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface AdminSubscriptionRow {
  id: string;
  organizationId: string;
  organizationName: string;
  planKey: string;
  planName: string;
  status: string;
  billingCycle: string;
  startDate: string;
  renewalDate: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  provider: string;
}

export interface AdminFeatureRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  enabled: boolean;
  availablePlans: string[];
  usageLimit: number | null;
}

/** One plan of the catalog (`GET /admin/plans`). Money is in minor units (paise); a null limit is unlimited. */
export interface AdminPlan {
  id: string;
  key: string;
  name: string;
  description: string | null;
  price: number;
  yearlyPrice?: number | null;
  currency: string;
  billingCycle?: "MONTHLY" | "YEARLY";
  trialDays: number;
  customPricing: boolean;
  monthlyCredits: number;
  maxUsers: number | null;
  maxAgents: number | null;
  maxDocuments: number | null;
  features: string[];
  voiceCloningEnabled: boolean;
  whatsappEnabled: boolean;
  multipleAgentsEnabled: boolean;
  bulkCallingEnabled: boolean;
  automationEnabled: boolean;
  apiAccessEnabled: boolean;
  recommended?: boolean;
  active: boolean;
  /** Organizations whose subscription on this plan is still running. */
  activeSubscribers?: number;
  createdAt?: string | null;
}

/** What the plan form edits. `key` only matters when creating: it is the plan's permanent identifier. */
export interface AdminPlanInput {
  key: string;
  name: string;
  description: string;
  price: number;
  currency: string;
  billingCycle: "MONTHLY" | "YEARLY";
  trialDays: number;
  monthlyCredits: number;
  maxUsers: number | null;
  maxAgents: number | null;
  maxDocuments: number | null;
  features: string[];
  voiceCloningEnabled: boolean;
  whatsappEnabled: boolean;
  multipleAgentsEnabled: boolean;
  bulkCallingEnabled: boolean;
  automationEnabled: boolean;
  apiAccessEnabled: boolean;
  active: boolean;
}

/** One row of `GET /admin/payments`: a payment of any organization. `amount` is in minor units. */
export interface AdminPaymentRow {
  id: string;
  timestamp: string;
  organization: { id: string; name: string } | null;
  planName: string | null;
  amount: number;
  currency: string;
  razorpayPaymentId: string | null;
  status: string;
  event: string | null;
  invoiceNumber: string | null;
}

export function useAdminDashboard(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["admin", "dashboard"],
    queryFn: () => request<AdminDashboardResponse>("/admin/dashboard"),
  });
}

export function useAdminOrganizations(search = "", enabled = true) {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return useQuery({
    enabled,
    queryKey: ["admin", "organizations", search],
    queryFn: ({ signal }) => request<{ items: AdminOrgRow[]; total: number }>(`/admin/organizations${qs}`, { signal }),
  });
}

export function useAdminOrganizationDetail(id: string | null) {
  return useQuery({
    queryKey: ["admin", "organization", id],
    queryFn: () => request<AdminOrgDetail>(`/admin/organizations/${id}`),
    enabled: !!id,
  });
}

export function useAdminUsers(search = "", enabled = true) {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return useQuery({
    enabled,
    queryKey: ["admin", "users", search],
    queryFn: ({ signal }) => request<{ items: AdminUserRow[]; total: number }>(`/admin/users${qs}`, { signal }),
  });
}

export function useAdminSubscriptions(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["admin", "subscriptions"],
    queryFn: () => request<{ items: AdminSubscriptionRow[]; total: number }>("/admin/subscriptions"),
  });
}

export function useAdminPlans() {
  return useQuery({
    queryKey: ["admin", "plans"],
    queryFn: () => request<{ plans: AdminPlan[] }>("/admin/plans"),
  });
}

export function useAdminPayments(page: number, pageSize = 25) {
  return useQuery({
    queryKey: ["admin", "payments", page, pageSize],
    queryFn: () => request<{ items: AdminPaymentRow[]; total: number; page: number; pageSize: number }>(`/admin/payments?page=${page}&pageSize=${pageSize}`),
    placeholderData: keepPreviousData,
  });
}

export function useAdminCredits(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["admin", "credits"],
    queryFn: () =>
      request<{
        summary: { totalGenerated: number; totalUsed: number; totalRemaining: number };
        transactions: { items: { id: string; organizationName: string; feature: string; creditsUsed: number; user: string; createdAt: string }[] };
      }>("/admin/credits"),
  });
}

export function useAdminFeatures(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["admin", "features"],
    queryFn: () => request<{ features: AdminFeatureRow[] }>("/admin/features"),
  });
}

export function useAdminAuditLogs(enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["admin", "audit-logs"],
    queryFn: () =>
      request<{ items: { id: string; action: string; module: string; resourceType: string; ipAddress?: string | null; createdAt: string }[] }>("/admin/audit-logs"),
  });
}

export function useAdminSettings() {
  return useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => request<{ settings: Record<string, unknown> }>("/admin/settings"),
  });
}

export function useAdminMutations() {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: ["admin"] });

  return {
    setOrgStatus: useMutation({
      mutationFn: ({ id, status, reason }: { id: string; status: "ACTIVE" | "SUSPENDED"; reason?: string }) =>
        request(`/admin/organizations/${id}/status`, { method: "PUT", body: { status, reason } }),
      onSuccess: invalidate,
    }),
    setUserStatus: useMutation({
      mutationFn: ({ id, status }: { id: string; status: "ACTIVE" | "SUSPENDED" }) =>
        request(`/admin/users/${id}/status`, { method: "PUT", body: { status } }),
      onSuccess: invalidate,
    }),
    addCredits: useMutation({
      mutationFn: (body: { organizationId: string; amount: number; reason?: string }) =>
        request(`/admin/organizations/${body.organizationId}/credits`, { method: "POST", body: { credits: body.amount, reason: body.reason } }),
      onSuccess: invalidate,
    }),
    changeOrgPlan: useMutation({
      mutationFn: ({ id, planKey, billingCycle = "MONTHLY" }: { id: string; planKey: string; billingCycle?: "MONTHLY" | "YEARLY" }) =>
        request(`/admin/organizations/${id}/plan`, { method: "PUT", body: { planKey, billingCycle } }),
      onSuccess: invalidate,
    }),
    updatePlan: useMutation({
      mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
        request(`/admin/plans/${id}`, { method: "PUT", body: patch }),
      onSuccess: invalidate,
    }),
    /**
     * The create endpoint takes the plan's content; billing cycle and active status are columns it
     * leaves at their defaults, so a non-default value is applied with an update right after.
     */
    createPlan: useMutation({
      mutationFn: async ({ maxUsers, billingCycle, active, ...plan }: AdminPlanInput) => {
        const created = await request<{ id: string; key: string }>("/admin/plans", { method: "POST", body: { ...plan, teamLimit: maxUsers } });
        if (billingCycle !== "MONTHLY" || !active) await request(`/admin/plans/${created.id}`, { method: "PUT", body: { billingCycle, active } });
        return created;
      },
      onSuccess: invalidate,
      // The plan may exist even though its follow-up update failed.
      onError: invalidate,
    }),
    /** Applies to new subscriptions: organizations already on the plan keep what they bought until they renew or are migrated. */
    savePlan: useMutation({
      mutationFn: ({ id, plan: { key: _key, maxUsers, ...plan } }: { id: string; plan: AdminPlanInput }) =>
        request(`/admin/plans/${id}`, { method: "PUT", body: { ...plan, userLimit: maxUsers } }),
      onSuccess: invalidate,
    }),
    /** 409 `PLAN_IN_USE` while organizations are subscribed to it, 409 `PLAN_PROTECTED` for the trial plan. */
    deletePlan: useMutation({
      mutationFn: (id: string) => request<{ deleted: boolean }>(`/admin/plans/${id}`, { method: "DELETE" }),
      onSuccess: invalidate,
    }),
    updateFeature: useMutation({
      mutationFn: ({ key, body }: { key: string; body: Omit<AdminFeatureRow, "id" | "key"> }) =>
        request(`/admin/features/${key}`, { method: "PUT", body }),
      onSuccess: invalidate,
    }),
    updateSettings: useMutation({
      mutationFn: (settings: Record<string, unknown>) =>
        request("/admin/settings", { method: "PUT", body: { settings } }),
      onSuccess: invalidate,
    }),
  };
}
