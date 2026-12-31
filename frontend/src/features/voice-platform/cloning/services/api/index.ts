import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { Paginated, VoiceClone } from "@/features/voice-platform/shared/models/types";

/** What `GET /voice/cloning/capabilities` returns: live or simulated cloning, policy and limits. */
export interface CloningCapabilities {
  mode: "live" | "demo";
  providerKey: string | null;
  providerName: string | null;
  requireConsent: boolean;
  limits: { maxFileBytes: number; maxTotalBytes: number; maxFiles: number; minSeconds: number; recommendedSeconds: number; idealMinSeconds: number; idealMaxSeconds: number; maxRecordingSeconds: number };
  stages: string[];
  processingMs: number;
}

export interface CloneListQuery {
  status?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

/** A new sample: the audio plus what the browser measured. */
export interface SampleDraft {
  id: string;
  file: File;
  durationSec: number | null;
  source: "upload" | "recording";
  url: string;
}

export interface CreateCloneInput {
  name: string;
  description: string;
  type: "instant" | "professional";
  language: string | null;
  gender: string | null;
  accent: string | null;
  speakerName: string;
  consent: boolean;
  visibility: "private" | "team" | "organization";
  userIds: string[];
  removeBackgroundNoise: boolean;
  departmentId?: string;
  samples: SampleDraft[];
}

const sampleFields = (samples: SampleDraft[]) => ({
  durations: JSON.stringify(samples.map((s) => (s.durationSec ? Math.round(s.durationSec * 10) / 10 : null))),
  sources: JSON.stringify(samples.map((s) => s.source)),
});

/** Clones list. Polls every 1.5 s while any clone is processing. */
export function useClones(query: CloneListQuery) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("cloning", "list", query),
    queryFn: ({ signal }) => api.get<Paginated<VoiceClone>>("/cloning", { pageSize: 100, ...query }, signal),
    placeholderData: (data, previous) => previous?.queryKey[0] === key()[0] ? data : undefined,
    refetchInterval: (q) => (!q.state.error && q.state.data?.items.some((c) => c.status === "PROCESSING") ? 1500 : false),
  });
}

export function useClone(id: string | null) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("cloning", "detail", id),
    queryFn: ({ signal }) => api.get<VoiceClone>(`/cloning/${id}`, undefined, signal),
    enabled: !!id,
    refetchInterval: (q) => (!q.state.error && q.state.data?.status === "PROCESSING" ? 1500 : false),
  });
}

export function useCloningCapabilities() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("cloning", "capabilities"),
    queryFn: ({ signal }) => api.get<CloningCapabilities>("/cloning/capabilities", undefined, signal),
    staleTime: 30_000,
  });
}

export function useCloneMutations() {
  const { api, key } = useVoiceApi();
  // Clones add library voices, so refresh the library and dashboard too.
  const invalidate = [key("cloning"), key("library"), key("dashboard")];
  return {
    create: useApiMutation<CreateCloneInput, VoiceClone>({
      mutationFn: (v) =>
        api.uploadMany<VoiceClone>(
          "/cloning",
          v.samples.map((s) => s.file),
          {
            name: v.name,
            description: v.description || undefined,
            type: v.type,
            language: v.language ?? undefined,
            gender: v.gender ?? undefined,
            accent: v.accent ?? undefined,
            speakerName: v.speakerName,
            consent: v.consent ? "true" : "false",
            visibility: v.visibility,
            departmentId: v.departmentId,
            userIds: JSON.stringify(v.userIds),
            removeBackgroundNoise: v.removeBackgroundNoise ? "true" : "false",
            ...sampleFields(v.samples),
          },
        ),
      invalidate,
      success: (c) => (c.status === "READY" ? `${c.name} is ready` : `Cloning ${c.name}…`),
    }),
    update: useApiMutation<{ id: string; body: { name?: string; description?: string; permissions?: VoiceClone["permissions"] } }, VoiceClone>({
      mutationFn: ({ id, body }) => api.patch(`/cloning/${id}`, body),
      invalidate,
      success: "Clone updated",
    }),
    retry: useApiMutation<{ clone: VoiceClone; samples?: SampleDraft[] }, VoiceClone>({
      mutationFn: ({ clone, samples }) =>
        samples?.length ? api.uploadMany<VoiceClone>(`/cloning/${clone.id}/retry`, samples.map((s) => s.file), sampleFields(samples)) : api.post(`/cloning/${clone.id}/retry`, {}),
      invalidate,
      success: (c) => `Retrying ${c.name}`,
    }),
    remove: useApiMutation<VoiceClone, { success: boolean }>({
      mutationFn: (c) => api.delete(`/cloning/${c.id}`),
      invalidate,
      success: (_r, c) => `${c.name} deleted`,
    }),
  };
}
