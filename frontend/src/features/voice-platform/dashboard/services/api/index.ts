import { useQuery } from "@tanstack/react-query";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { VoiceDashboard } from "@/features/voice-platform/shared/models/types";

/** Voice Platform dashboard; live parts refresh every 15 s. */
export function useVoiceDashboard() {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("dashboard"), queryFn: ({ signal }) => api.get<VoiceDashboard>("/dashboard", undefined, signal), refetchInterval: q => q.state.error ? false : 15_000 });
}
