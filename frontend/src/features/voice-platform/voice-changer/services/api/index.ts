import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { Paginated, VoiceChangerPreset, VoiceChangerSettings } from "@/features/voice-platform/shared/models/types";

export interface PresetInput {
  name: string;
  description?: string;
  settings: VoiceChangerSettings;
  targetVoiceId?: string | null;
  isDefault?: boolean;
}

export function usePresets() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("changer", "presets"),
    queryFn: () => api.get<Paginated<VoiceChangerPreset>>("/changer/presets", { pageSize: 200 }),
    select: (d) => d.items,
  });
}

export function usePresetMutations() {
  const { api, key } = useVoiceApi();
  const invalidate = [key("changer")];
  return {
    create: useApiMutation<PresetInput, VoiceChangerPreset>({
      mutationFn: (body) => api.post("/changer/presets", body),
      invalidate,
      success: (p) => `Saved preset "${p.name}"`,
    }),
    update: useApiMutation<{ id: string; body: Partial<PresetInput> }, VoiceChangerPreset>({
      mutationFn: ({ id, body }) => api.patch(`/changer/presets/${id}`, body),
      invalidate,
      success: (p) => `Updated "${p.name}"`,
    }),
    duplicate: useApiMutation<VoiceChangerPreset, VoiceChangerPreset>({
      mutationFn: (p) => api.post(`/changer/presets/${p.id}/duplicate`),
      invalidate,
      success: (p) => `Created "${p.name}"`,
    }),
    makeDefault: useApiMutation<VoiceChangerPreset, VoiceChangerPreset>({
      mutationFn: (p) => api.post(`/changer/presets/${p.id}/default`),
      invalidate,
      success: (p) => `"${p.name}" is now the default`,
    }),
    remove: useApiMutation<VoiceChangerPreset, { success: boolean }>({
      mutationFn: (p) => api.delete(`/changer/presets/${p.id}`),
      invalidate,
      success: (_r, p) => `Deleted "${p.name}"`,
    }),
  };
}
