import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { AuditDetail, AuditEntry, AuditFacets } from "@/features/foundation/audit/models/types";

const MODULE = "audit";

/** Data access for the Audit log (React Query over the org-scoped REST API). */
export function useAuditLog(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: ({ signal }) => api.get<Paginated<AuditEntry>>("/audit", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useAuditEntry(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", id),
    queryFn: () => api.get<AuditDetail>(`/audit/${id}`),
    enabled: !!id,
  });
}

export function useAuditFacets() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "facets"),
    queryFn: () => api.get<AuditFacets>("/audit/facets"),
    staleTime: 60_000,
  });
}
