import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import type { ListQuery, Paginated } from "@/shared/models/types";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { VoiceRecording } from "@/features/voice-platform/shared/models/types";
import type { RecordingsSummary } from "@/features/voice-platform/recordings/models/types";

export interface RecordingListQuery extends ListQuery {
  agentId?: string;
  from?: string;
  to?: string;
}

export function useRecordings(query: RecordingListQuery) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("recordings", "list", query),
    queryFn: ({ signal }) => api.get<Paginated<VoiceRecording>>("/recordings", query as Record<string, unknown>, signal),
    placeholderData: (data, previous) => previous?.queryKey[0] === key()[0] ? data : undefined,
  });
}

export function useRecordingsSummary() {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("recordings", "summary"), queryFn: () => api.get<RecordingsSummary>("/recordings/summary") });
}

export function useRecordingMutations() {
  const { api, key } = useVoiceApi();
  return {
    remove: useApiMutation<string, { success: boolean }>({
      mutationFn: (id) => api.delete(`/recordings/${id}`),
      invalidate: [key("recordings"), key("calls"), key("conversations"), key("dashboard")],
      success: "Recording deleted",
    }),
    downloadTranscript: (id: string) => api.download(`/recordings/${id}/transcript`, `transcript-${id}.txt`),
  };
}
