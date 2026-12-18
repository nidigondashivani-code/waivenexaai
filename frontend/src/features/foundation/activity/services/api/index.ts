import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "@wavenexa/ui";
import * as React from "react";
import { ApiError } from "@/services/api/client";
import { useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { ActivityDetail, ActivityEntry, ActivityFacets } from "@/features/foundation/activity/models/types";

const MODULE = "activity";

/** Data access for the Activity log (React Query over the org-scoped REST API). */
export function useActivity(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: ({ signal }) => api.get<Paginated<ActivityEntry>>("/activity", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useActivityEntry(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", id),
    queryFn: () => api.get<ActivityDetail>(`/activity/${id}`),
    enabled: !!id,
  });
}

export function useActivityFacets() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "facets"),
    queryFn: () => api.get<ActivityFacets>("/activity/facets"),
    staleTime: 10 * 60_000,
  });
}

/** CSV download with a pending flag and an error toast (used by Activity and Audit). */
export function useCsvExport(path: string, filename: string) {
  const { api } = useOrg();
  const [pending, setPending] = React.useState(false);
  const run = React.useCallback(
    async (query: Record<string, unknown>) => {
      setPending(true);
      try {
        await api.download(path, filename, query);
        toast.success("Export downloaded");
      } catch (err) {
        toast.error(err instanceof ApiError ? err.message : "The export failed. Please try again.");
      } finally {
        setPending(false);
      }
    },
    [api, path, filename],
  );
  return { run, pending };
}
