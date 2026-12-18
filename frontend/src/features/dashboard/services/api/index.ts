import { useQuery } from "@tanstack/react-query";
import { useOrg, qk } from "@/shared";
import type { DashboardOverview } from "@/features/dashboard/models/types";

/** The dashboard overview (server caches it for 30 s; refreshed every minute while open). */
export function useDashboardOverview() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, "dashboard", "overview"),
    queryFn: () => api.get<DashboardOverview>("/dashboard/overview"),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}
