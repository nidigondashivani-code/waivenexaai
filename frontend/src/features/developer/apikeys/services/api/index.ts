import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { ApiKey, ApiKeyUsage, ApiKeyWithSecret, ScopeGroup } from "@/features/developer/apikeys/models/types";

const MODULE = "api-keys";

export type ApiKeyBody = {
  name: string;
  description?: string | null;
  scopes: string[];
  expiresAt?: string | null;
};

/** Data access for organization API keys (React Query over the org-scoped REST API). */
export function useApiKeys(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: ({ signal }) => api.get<Paginated<ApiKey>>("/api-keys", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useApiKey(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", id),
    queryFn: () => api.get<ApiKey>(`/api-keys/${id}`),
    enabled: !!id,
  });
}

export function useApiKeyUsage(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "usage", id),
    queryFn: () => api.get<ApiKeyUsage>(`/api-keys/${id}/usage`),
    enabled: !!id,
    refetchInterval: 60_000,
  });
}

/** Scopes the current user can grant (their own permissions), grouped by module. */
export function useGrantableScopes(path: "/api-keys/scopes" | "/developer/tokens/scopes" = "/api-keys/scopes", enabled = true) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "scopes", path),
    queryFn: () => api.get<ScopeGroup[]>(path),
    staleTime: 60_000,
    enabled,
  });
}

export function useApiKeyMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    create: useApiMutation<ApiKeyBody, ApiKeyWithSecret>({
      mutationFn: (body) => api.post("/api-keys", body),
      invalidate,
      success: (r) => `${r.apiKey.name} created`,
    }),
    update: useApiMutation<{ id: string; body: Partial<ApiKeyBody> }, ApiKey>({
      mutationFn: ({ id, body }) => api.patch(`/api-keys/${id}`, body),
      invalidate,
      success: "API key updated",
    }),
    regenerate: useApiMutation<ApiKey, ApiKeyWithSecret>({
      mutationFn: (k) => api.post(`/api-keys/${k.id}/regenerate`),
      invalidate,
      success: (_r, k) => `${k.name} regenerated. The old key no longer works.`,
    }),
    revoke: useApiMutation<ApiKey, ApiKey>({
      mutationFn: (k) => api.post(`/api-keys/${k.id}/revoke`),
      invalidate,
      success: (_r, k) => `${k.name} deactivated`,
    }),
    remove: useApiMutation<ApiKey, void>({
      mutationFn: (k) => api.delete(`/api-keys/${k.id}`),
      invalidate,
      success: (_r, k) => `${k.name} deleted`,
    }),
  };
}
