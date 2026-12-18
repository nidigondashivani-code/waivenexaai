import { useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk } from "@/shared";
import type { AiSettings, AiSettingsInput, AiSettingsOptions } from "@/features/settings/models/types";

const MODULE = "settings";

/** Data access for organization settings (AI defaults). */
export function useAiSettingsOptions() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "ai-options"), queryFn: () => api.get<AiSettingsOptions>("/settings/ai/options"), staleTime: 60 * 60 * 1000 });
}

export function useAiSettings() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "ai"), queryFn: () => api.get<AiSettings>("/settings/ai") });
}

export function useSettingsMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    updateAi: useApiMutation<AiSettingsInput, AiSettings>({
      mutationFn: (body) => api.patch("/settings/ai", body),
      invalidate,
      success: "AI defaults saved",
      onError: () => true,
    }),
    resetAi: useApiMutation<void, AiSettings>({
      mutationFn: () => api.post("/settings/ai/reset"),
      invalidate,
      success: "AI defaults restored",
    }),
  };
}
