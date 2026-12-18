import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { AnalyticsRange, VoiceAnalytics } from "@/features/voice-platform/shared/models/types";

export function useVoiceAnalytics(range: AnalyticsRange) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("analytics", range),
    queryFn: () => api.get<VoiceAnalytics>("/analytics", { range }),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

export function useExportAnalytics() {
  const { api } = useVoiceApi();
  return (range: AnalyticsRange) => api.download("/analytics/export", `voice-analytics-${range}.csv`, { range });
}
