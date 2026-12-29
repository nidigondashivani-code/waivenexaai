import { useQuery } from "@tanstack/react-query";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { VoiceSectors } from "@/features/voice-platform/shared/models/types";

/** The departments the signed-in person builds agents for, with what each one already has. */
export function useSectors() {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("sectors"), queryFn: ({ signal }) => api.get<VoiceSectors>("/sectors", undefined, signal), staleTime: 30_000 });
}

/** Owners may switch any agent, voice or knowledge source off (a presentation hint: the API enforces it). */
export function useIsOwner(): boolean {
  const { role } = useOrg();
  return role === "OWNER" || role === "ADMIN";
}

/** The switch of each kind of resource. */
const SWITCH = {
  agents: (id: string) => `/agents/${id}/enabled`,
  profiles: (id: string) => `/profiles/${id}/enabled`,
  clones: (id: string) => `/clones/${id}/enabled`,
  knowledge: (id: string) => `/knowledge/${id}/enabled`,
};
export type SwitchableKind = keyof typeof SWITCH;

export function useSetEnabled(kind: SwitchableKind) {
  const { api, key } = useVoiceApi();
  return useApiMutation<{ id: string; name: string; enabled: boolean }, { id: string; enabled: boolean }>({
    mutationFn: ({ id, enabled }) => api.patch(SWITCH[kind](id), { enabled }),
    // A disabled voice or source changes what the agents using it can do.
    invalidate: [key("agents"), key("profiles"), key("cloning"), key("library"), key("knowledge"), key("dashboard")],
    success: (r, v) => `${v.name} ${r.enabled ? "enabled" : "disabled"}`,
  });
}
