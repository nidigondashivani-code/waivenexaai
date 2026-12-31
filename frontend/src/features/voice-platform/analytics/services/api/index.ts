import { useQuery } from "@tanstack/react-query";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { AnalyticsRange, VoiceAnalytics } from "@/features/voice-platform/shared/models/types";

export function useVoiceAnalytics(range: AnalyticsRange) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("analytics", range),
    queryFn: ({ signal }) => api.get<VoiceAnalytics>("/analytics", { range }, signal),
    placeholderData: (data, previous) => previous?.queryKey[0] === key()[0] ? data : undefined,
    refetchInterval: q => q.state.error ? false : 60_000,
  });
}

export function useExportAnalytics() {
  const { api } = useVoiceApi();
  return (range: AnalyticsRange) => api.download("/analytics/export", `voice-analytics-${range}.csv`, { range });
}
