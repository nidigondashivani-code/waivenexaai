import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { ApiKey, ApiKeyWithSecret } from "@/features/developer/apikeys/models/types";
import type { ApiKeyBody } from "@/features/developer/apikeys/services/api";
import type { ApiLogRow, DeveloperOverview, OAuthApp, OAuthAppWithSecret } from "@/features/developer/models/types";

const MODULE = "developer";

export type OAuthAppBody = {
  name: string;
  description?: string | null;
  homepageUrl?: string | null;
  redirectUris: string[];
  scopes: string[];
};

/** Data access for the developer portal (overview, OAuth apps, personal access tokens, request logs). */
export function useDeveloperOverview() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "overview"),
    queryFn: () => api.get<DeveloperOverview>("/developer/overview"),
  });
}

export function useOAuthApps() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "oauth-apps"),
    queryFn: () => api.get<OAuthApp[]>("/developer/oauth-apps"),
  });
}

export function usePersonalTokens(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "tokens", query),
    queryFn: ({ signal }) => api.get<Paginated<ApiKey>>("/developer/tokens", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useApiLogs(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "logs", query),
    queryFn: ({ signal }) => api.get<Paginated<ApiLogRow>>("/developer/logs", query, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
}

export function useDeveloperMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    createApp: useApiMutation<OAuthAppBody, OAuthAppWithSecret>({
      mutationFn: (body) => api.post("/developer/oauth-apps", body),
      invalidate,
      success: (r) => `${r.app.name} registered`,
    }),
    updateApp: useApiMutation<{ id: string; body: Partial<OAuthAppBody> }, OAuthApp>({
      mutationFn: ({ id, body }) => api.patch(`/developer/oauth-apps/${id}`, body),
      invalidate,
      success: "OAuth app updated",
    }),
    rotateAppSecret: useApiMutation<OAuthApp, OAuthAppWithSecret>({
      mutationFn: (a) => api.post(`/developer/oauth-apps/${a.id}/rotate-secret`),
      invalidate,
      success: "Client secret rotated",
    }),
    deleteApp: useApiMutation<OAuthApp, void>({
      mutationFn: (a) => api.delete(`/developer/oauth-apps/${a.id}`),
      invalidate,
      success: (_r, a) => `${a.name} deleted`,
    }),
    createToken: useApiMutation<ApiKeyBody, ApiKeyWithSecret>({
      mutationFn: (body) => api.post("/developer/tokens", body),
      invalidate,
      success: (r) => `${r.apiKey.name} created`,
    }),
    revokeToken: useApiMutation<ApiKey, ApiKey>({
      mutationFn: (t) => api.post(`/developer/tokens/${t.id}/revoke`),
      invalidate,
      success: (_r, t) => `${t.name} revoked`,
    }),
    deleteToken: useApiMutation<ApiKey, void>({
      mutationFn: (t) => api.delete(`/developer/tokens/${t.id}`),
      invalidate,
      success: (_r, t) => `${t.name} deleted`,
    }),
  };
}
