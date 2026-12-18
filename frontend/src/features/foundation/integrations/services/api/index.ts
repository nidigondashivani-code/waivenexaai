import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { toast } from "@wavenexa/ui";
import { useApiMutation, useOrg, qk } from "@/shared";
import type { ConnectIntegrationBody, IntegrationListQuery, IntegrationProvider, ReconnectResult } from "@/features/foundation/integrations/models/types";

const MODULE = "integrations";

/** Provider catalog (with this organization's connection state), filtered server-side. */
export function useIntegrations(query: IntegrationListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: ({ signal }) => api.get<IntegrationProvider[]>("/integrations", { search: query.search, category: query.category }, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useIntegration(key: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", key),
    queryFn: () => api.get<IntegrationProvider>(`/integrations/${encodeURIComponent(key!)}`),
    enabled: !!key,
  });
}

const path = (key: string, suffix = "") => `/integrations/${encodeURIComponent(key)}${suffix}`;

export function useIntegrationMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    /** api_key / basic / none. Errors are rendered inline by the connect form, so no toast. */
    connect: useApiMutation<{ key: string; body: ConnectIntegrationBody }, IntegrationProvider>({
      mutationFn: ({ key, body }) => api.post(path(key, "/connect"), body),
      invalidate,
      success: (p) => `${p.name} connected`,
      onError: () => true,
    }),
    /** Returns the provider's consent URL; the caller redirects the browser to it. */
    startOAuth: useApiMutation<{ key: string; fields?: Record<string, string>; silent?: boolean }, { authorizeUrl: string }>({
      mutationFn: ({ key, fields }) => api.post(path(key, "/oauth/start"), fields ? { fields } : {}),
      onSuccess: ({ authorizeUrl }) => window.location.assign(authorizeUrl),
      onError: (_e, vars) => !!vars.silent,
    }),
    test: useApiMutation<IntegrationProvider, IntegrationProvider>({
      mutationFn: (p) => api.post(path(p.key, "/test")),
      invalidate,
      onSuccess: (p) => {
        if (p.connection?.status === "CONNECTED") toast.success(`${p.name} connection verified`);
        else toast.error(`${p.name} check failed`, { description: p.connection?.lastError ?? undefined });
      },
    }),
    reconnect: useApiMutation<IntegrationProvider, ReconnectResult>({
      mutationFn: (p) => api.post(path(p.key, "/reconnect")),
      invalidate,
      onSuccess: (r) => {
        if (r.authorizeUrl) {
          window.location.assign(r.authorizeUrl);
          return;
        }
        if (r.provider.connection?.status === "CONNECTED") toast.success(`${r.provider.name} reconnected`);
        else toast.error(`${r.provider.name} couldn't reconnect`, { description: r.provider.connection?.lastError ?? undefined });
      },
    }),
    disconnect: useApiMutation<IntegrationProvider, IntegrationProvider>({
      mutationFn: (p) => api.delete<IntegrationProvider>(path(p.key)),
      invalidate,
      success: (p) => `${p.name} disconnected`,
    }),
  };
}
