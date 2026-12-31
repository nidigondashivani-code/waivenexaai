import { useQuery } from "@tanstack/react-query";
import { useOrg, qk } from "@/shared";
import type { DashboardOverview } from "@/features/dashboard/models/types";

/** The dashboard overview (server caches it for 30 s; refreshed every minute while open). */
export function useDashboardOverview(enabled = true) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, "dashboard", "overview"),
    enabled,
    queryFn: ({ signal }) => api.get<DashboardOverview>("/dashboard/overview", undefined, { signal }),
    staleTime: 30_000,
    refetchInterval: q => q.state.error ? false : 60_000,
  });
}

export interface EmployeeDashboardData {
  leads: { total: number; open: number; closed: number; won: number; closedThisMonth: number };
  tasks: { total: number; open: number; completed: number; overdue: number };
  ai: { requests: number; creditsUsed: number; voiceMinutes: number };
}

/** Personal analytics only; the API scopes this response to the authenticated employee. */
export function useEmployeeDashboard(enabled: boolean, userId: string | undefined) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, "dashboard", "employee", userId),
    queryFn: ({ signal }) => api.get<EmployeeDashboardData>("/analytics/me", { range: "monthly" }, { signal }),
    enabled: enabled && !!userId,
    staleTime: 30_000,
  });
}
