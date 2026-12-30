import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";

export interface UnifiedVoiceAsset {
  id: string;
  organizationId: string;
  voiceName: string;
  description: string;
  voiceType: "RECORDED" | "CUSTOMIZED" | "CLONED" | "GENERATED" | "IMPORTED";
  sourceVoiceId: string | null;
  category: string;
  language: string;
  gender: "NEUTRAL" | "MALE" | "FEMALE";
  accent: string;
  speakingStyle: string;
  emotions: string[];
  duration: number;
  sampleRate: number;
  bitRate: number;
  noiseLevel: string;
  qualityScore: number;
  originalAudioUrl: string | null;
  processedAudioUrl: string | null;
  providerVoiceId: string;
  providerName: string;
  cloneStatus: string;
  status: string;
  assignedAgentIds: string[];
  assignedAgents: { id: string; name: string; role: string }[];
  createdBy: { id: string; name: string | null; email: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface UnifiedVoiceActivityRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  after: Record<string, unknown> | null;
  createdAt: string;
}

export function useUnifiedVoices(filters: { search?: string; voiceType?: string; language?: string; page?: number; pageSize?: number } = {}) {
  const { api, organizationId } = useVoiceApi();
  return useQuery({
    queryKey: ["unified-voices", organizationId, filters],
    enabled: !!organizationId,
    queryFn: () =>
      api.get<{ items: UnifiedVoiceAsset[]; total: number; page: number; pageSize: number }>("/../voices/library", {
        ...(filters.search ? { search: filters.search } : {}),
        ...(filters.voiceType && filters.voiceType !== "ALL" ? { voiceType: filters.voiceType } : {}),
        ...(filters.language ? { language: filters.language } : {}),
        page: filters.page ?? 1,
        pageSize: filters.pageSize ?? 25,
      }),
  });
}

export function useUnifiedVoiceActivity() {
  const { api, organizationId } = useVoiceApi();
  return useQuery({
    queryKey: ["unified-voices-activity", organizationId],
    enabled: !!organizationId,
    queryFn: () => api.get<{ items: UnifiedVoiceActivityRow[] }>("/../voices/activity"),
    select: (d) => d.items,
  });
}

export function useUnifiedVoiceMutations() {
  const { api, organizationId } = useVoiceApi();
  const invalidate = [["unified-voices", organizationId], ["unified-voices-activity", organizationId], ["credits"]];
  return {
    recordVoice: useApiMutation<FormData, UnifiedVoiceAsset>({
      mutationFn: (form) => api.post("/../voices/record", form),
      invalidate,
    }),
    uploadVoice: useApiMutation<FormData, UnifiedVoiceAsset>({
      mutationFn: (form) => api.post("/../voices/upload", form),
      invalidate,
    }),
    updateVoice: useApiMutation<{ id: string; body: Record<string, unknown> }, UnifiedVoiceAsset>({
      mutationFn: ({ id, body }) => api.put(`/../voices/${id}`, body),
      invalidate,
      success: (v) => `Updated "${v.voiceName}"`,
    }),
    deleteVoice: useApiMutation<UnifiedVoiceAsset, { deleted: boolean }>({
      mutationFn: (v) => api.delete(`/../voices/${v.id}`),
      invalidate,
      success: (_r, v) => `Deleted "${v.voiceName}"`,
    }),
    cloneVoice: useApiMutation<{ voice: UnifiedVoiceAsset; agentIds?: string[] }, UnifiedVoiceAsset>({
      mutationFn: ({ voice, agentIds }) => api.post(`/../voices/${voice.id}/clone`, agentIds?.length ? { agentIds } : {}),
      invalidate: [...invalidate, ["voice", organizationId, "clones"], ["voice", organizationId, "agents"], ["voice", organizationId, "changer", "agents"]],
      success: (v) => `Cloned "${v.voiceName}" (15 credits)`,
    }),
    assignAgents: useApiMutation<{ id: string; agentIds: string[]; replaceExisting?: boolean }, UnifiedVoiceAsset>({
      mutationFn: ({ id, agentIds, replaceExisting }) => api.post(`/../voices/${id}/assign-agent`, { agentIds, replaceExisting }),
      invalidate: [...invalidate, ["voice", organizationId, "changer", "agents"], ["voice", organizationId, "agents"]],
      success: (v) => `Updated agent assignments for "${v.voiceName}"`,
    }),
  };
}
