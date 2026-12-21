import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
    revenue: { daily: number; monthly: number; yearly: number };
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
    voice: { totalAgents: number; activeAgents: number; totalCalls: number; totalMinutes: number };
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

export function useAdminDashboard() {
  return useQuery({
    queryKey: ["admin", "dashboard"],
    queryFn: () => request<AdminDashboardResponse>("/admin/dashboard"),
  });
}

export function useAdminOrganizations(search = "") {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return useQuery({
    queryKey: ["admin", "organizations", search],
    queryFn: () => request<{ items: AdminOrgRow[]; total: number }>(`/admin/organizations${qs}`),
  });
}

export function useAdminOrganizationDetail(id: string | null) {
  return useQuery({
    queryKey: ["admin", "organization", id],
    queryFn: () => request<AdminOrgDetail>(`/admin/organizations/${id}`),
    enabled: !!id,
  });
}

export function useAdminUsers(search = "") {
  const qs = search ? `?search=${encodeURIComponent(search)}` : "";
  return useQuery({
    queryKey: ["admin", "users", search],
    queryFn: () => request<{ items: AdminUserRow[]; total: number }>(`/admin/users${qs}`),
  });
}

export function useAdminSubscriptions() {
  return useQuery({
    queryKey: ["admin", "subscriptions"],
    queryFn: () => request<{ items: AdminSubscriptionRow[]; total: number }>("/admin/subscriptions"),
  });
}

export function useAdminPlans() {
  return useQuery({
    queryKey: ["admin", "plans"],
    queryFn: () => request<{ plans: Record<string, unknown>[] }>("/admin/plans"),
  });
}

export function useAdminCredits() {
  return useQuery({
    queryKey: ["admin", "credits"],
    queryFn: () =>
      request<{
        summary: { totalGenerated: number; totalUsed: number; totalRemaining: number };
        transactions: { items: { id: string; organizationName: string; feature: string; creditsUsed: number; user: string; createdAt: string }[] };
      }>("/admin/credits"),
  });
}

export function useAdminFeatures() {
  return useQuery({
    queryKey: ["admin", "features"],
    queryFn: () => request<{ features: AdminFeatureRow[] }>("/admin/features"),
  });
}

export function useAdminAuditLogs() {
  return useQuery({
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
