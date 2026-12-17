import { useQuery } from "@tanstack/react-query";
import { useVoiceApi } from "@/modules/voice-platform/shared/services/api";
import type { VoiceDashboard } from "@/modules/voice-platform/shared/models/types";

/** Voice Platform dashboard; live parts refresh every 15 s. */
export function useVoiceDashboard() {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("dashboard"), queryFn: () => api.get<VoiceDashboard>("/dashboard"), refetchInterval: 15_000 });
}
