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
    queryFn: ({ signal }) => api.get<Paginated<VoiceChangerPreset>>("/changer/presets", { pageSize: 200 }, signal),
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

export interface AudioAnalysisResult {
  duration: number;
  sampleRate: number;
  bitRate: number;
  channels: number;
  language: string;
  qualityScore: number;
  noiseEstimation: { snrDb: number; label: string };
  speechSpeed: string;
  recommendations: string[];
}

export interface PreviewGenerationResult {
  generatedAt: string;
  creditsUsed: number;
  remainingCredits: number;
  metrics: {
    voiceMatch: number;
    naturalness: number;
    clarity: number;
    emotion: number;
    noiseScore: number;
  };
  recommendations: string[];
  settings: VoiceChangerSettings;
}

export interface TestConversationResult {
  text: string;
  audioBase64: string | null;
  mimeType: string;
  creditsUsed: number;
  remainingCredits: number;
  settings: VoiceChangerSettings;
}

export interface VoiceAgentAssignRow {
  id: string;
  name: string;
  role: string;
  status: string;
  assignedPresetId: string | null;
  assignedPresetName: string | null;
}

export interface ChangerActivityRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  actorId: string | null;
  after: Record<string, unknown> | null;
  createdAt: string;
}

export function useVoiceAgentsForPreset() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("changer", "agents"),
    queryFn: () => api.get<{ items: VoiceAgentAssignRow[] }>("/changer/agents"),
    select: (d) => d.items,
  });
}

export function useChangerActivity() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("changer", "activity"),
    queryFn: () => api.get<{ items: ChangerActivityRow[] }>("/changer/activity"),
    select: (d) => d.items,
  });
}

export function useChangerStudioMutations() {
  const { api, key, organizationId } = useVoiceApi();
  const invalidate = [key("changer"), ["credits"], ["voice", organizationId, "agents"]];
  return {
    uploadAudio: useApiMutation<FormData, { audioId: string; fileName: string; mimeType: string; size: number; storedAt: string }>({
      mutationFn: (form) => api.post("/changer/audio", form),
      invalidate: [key("changer", "activity")],
    }),
    analyzeAudio: useApiMutation<Record<string, unknown>, AudioAnalysisResult>({
      mutationFn: (body) => api.post("/changer/analyze", body),
      invalidate: [key("changer", "activity")],
    }),
    generatePreview: useApiMutation<{ audioId?: string; settings: VoiceChangerSettings; duration?: number; noiseFloor?: number }, PreviewGenerationResult>({
      mutationFn: (body) => api.post("/changer/preview", body),
      invalidate,
      success: "Preview generated (5 credits used)",
    }),
    testConversation: useApiMutation<{ text: string; voiceId?: string; settings: VoiceChangerSettings }, TestConversationResult>({
      mutationFn: (body) => api.post("/changer/test-conversation", body),
      invalidate,
      success: "Test speech generated (10 credits used)",
    }),
    assignPreset: useApiMutation<{ presetId: string; agentIds: string[] }, { assignedCount: number; presetName: string }>({
      mutationFn: ({ presetId, agentIds }) => api.post(`/changer/presets/${presetId}/assign`, { agentIds }),
      invalidate: [key("changer", "agents"), key("changer", "activity")],
      success: (r) => `Assigned "${r.presetName}" to ${r.assignedCount} agent(s)`,
    }),
    unassignAgent: useApiMutation<string, { removed: boolean }>({
      mutationFn: (agentId) => api.delete(`/changer/agents/${agentId}/preset`),
      invalidate: [key("changer", "agents"), key("changer", "activity")],
      success: "Removed preset from agent",
    }),
    importPreset: useApiMutation<Record<string, unknown>, VoiceChangerPreset>({
      mutationFn: (json) => api.post("/changer/presets/import", json),
      invalidate: [key("changer")],
      success: (p) => `Imported preset "${p.name}"`,
    }),
  };
}
