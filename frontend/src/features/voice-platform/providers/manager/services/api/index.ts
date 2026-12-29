import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import {
  useVoiceApi,
  type ConnectionTestResult,
  type ProviderApiKeyResult,
  type ProviderCatalogEntry,
  type ProviderHealth,
  type ProviderSyncResult,
  type RegisterProviderInput,
  type UpdateProviderInput,
  type VoiceProviderConfig,
} from "@/features/voice-platform/shared";

export interface ProvidersResponse {
  items: VoiceProviderConfig[];
  catalog: ProviderCatalogEntry[];
}

/** Registered providers plus the catalog (`GET voice/providers`). */
export function useProviders() {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("providers"), queryFn: ({ signal }) => api.get<ProvidersResponse>("/providers", undefined, signal) });
}

/**
 * Provider mutations. Most changes affect voices, speech and the dashboard too, so they refresh the
 * whole voice namespace.
 */
export function useProviderMutations() {
  const { api, key } = useVoiceApi();
  const all = [key()];
  return {
    register: useApiMutation<RegisterProviderInput, VoiceProviderConfig>({
      mutationFn: (body) => api.post("/providers", body),
      invalidate: all,
      success: (p) => `${p.name} registered`,
    }),
    update: useApiMutation<{ id: string; body: UpdateProviderInput }, VoiceProviderConfig>({
      mutationFn: ({ id, body }) => api.patch(`/providers/${id}`, body),
      invalidate: [key("providers")],
      success: (p) => `${p.name} configuration saved`,
    }),
    setKey: useApiMutation<{ id: string; apiKey: string }, ProviderApiKeyResult>({
      mutationFn: ({ id, apiKey }) => api.put(`/providers/${id}/api-key`, { apiKey }),
      invalidate: all,
    }),
    removeKey: useApiMutation<VoiceProviderConfig, VoiceProviderConfig>({
      mutationFn: (p) => api.delete(`/providers/${p.id}/api-key`),
      invalidate: all,
      success: (p) => `${p.name} API key removed: back to demo mode`,
    }),
    test: useApiMutation<VoiceProviderConfig, ConnectionTestResult>({
      mutationFn: (p) => api.post(`/providers/${p.id}/test`),
      invalidate: [key("providers")],
    }),
    health: useApiMutation<VoiceProviderConfig, ProviderHealth>({
      mutationFn: (p) => api.post(`/providers/${p.id}/health`),
      invalidate: [key("providers"), key("dashboard")],
    }),
    setEnabled: useApiMutation<{ provider: VoiceProviderConfig; enabled: boolean }, VoiceProviderConfig>({
      mutationFn: ({ provider, enabled }) => api.post(`/providers/${provider.id}/${enabled ? "enable" : "disable"}`),
      invalidate: all,
      success: (p) => `${p.name} ${p.enabled ? "enabled" : "disabled"}`,
    }),
    makeDefault: useApiMutation<VoiceProviderConfig, VoiceProviderConfig>({
      mutationFn: (p) => api.post(`/providers/${p.id}/default`),
      invalidate: all,
      success: (p) => `${p.name} is now the default provider`,
    }),
    sync: useApiMutation<VoiceProviderConfig, ProviderSyncResult>({
      mutationFn: (p) => api.post(`/providers/${p.id}/sync`),
      invalidate: all,
      success: (r) => `Synced ${r.total} voices from ${r.provider.name} (${r.added} new, ${r.updated} updated, ${r.removed} removed)`,
    }),
    remove: useApiMutation<VoiceProviderConfig, { success: boolean }>({
      mutationFn: (p) => api.delete(`/providers/${p.id}`),
      invalidate: all,
      success: (_r, p) => `${p.name} removed`,
    }),
  };
}
