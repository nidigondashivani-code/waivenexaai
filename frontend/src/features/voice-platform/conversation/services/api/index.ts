import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "@wavenexa/ui";
import type { ListQuery, Paginated } from "@/shared/models/types";
import { useVoicePlayer, type SpokenLine } from "@/features/voice-platform/shared/services/hooks/use-voice-player";
import { useVoiceApi, type VoiceApi } from "@/features/voice-platform/shared/services/api";
import type { VoiceAgent, VoiceConversation, VoiceConversationDetail, VoiceGender, VoiceProfile } from "@/features/voice-platform/shared/models/types";

export interface ConversationListQuery extends ListQuery {
  agentId?: string;
  sentiment?: string;
  status?: string;
  escalated?: string;
  channel?: string;
  from?: string;
  to?: string;
}

export function useConversations(query: ConversationListQuery) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("conversations", "list", query),
    queryFn: ({ signal }) => api.get<Paginated<VoiceConversation>>("/conversations", query as Record<string, unknown>, signal),
    placeholderData: (data, previous) => previous?.queryKey[0] === key()[0] ? data : undefined,
  });
}

export function useConversation(id: string | null | undefined) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("conversations", "detail", id),
    queryFn: ({ signal }) => api.get<VoiceConversationDetail>(`/conversations/${id}`, undefined, signal),
    enabled: !!id,
    refetchInterval: (q) => (!q.state.error && q.state.data?.status === "ACTIVE" ? 5_000 : false),
  });
}

/** The voice gender of an agent (from its voice profile), or null when unknown. */
export function useAgentVoiceGender(agentId: string | null | undefined) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("agents", "voice-gender", agentId),
    enabled: !!agentId,
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: () => agentVoiceGender(api, agentId!),
  });
}

/** Agent → voice profile → voice gender; null when any step is missing. */
async function agentVoiceGender(api: VoiceApi, agentId: string): Promise<VoiceGender | null> {
  try {
    const agent = await api.get<VoiceAgent>(`/agents/${agentId}`);
    if (!agent.voiceProfileId) return null;
    const profile = await api.get<VoiceProfile>(`/profiles/${agent.voiceProfileId}`);
    return profile.voice?.gender ?? null;
  } catch {
    return null;
  }
}

/** Spoken lines of a transcript: the agent's voice gender (female by default), the customer the opposite. */
export function transcriptLines(conv: VoiceConversationDetail, agentGender: VoiceGender | null): SpokenLine[] {
  const agent: VoiceGender = agentGender === "male" ? "male" : "female";
  const customer: VoiceGender = agent === "female" ? "male" : "female";
  return conv.turns
    .filter((t) => t.speaker !== "system")
    .map((t) => ({ text: t.text, gender: t.speaker === "agent" ? agent : customer, language: conv.language, rate: 1.05 }));
}

/**
 * Simulated playback of a conversation (mock recordings have no audio): speaks the transcript with
 * two browser voices. `toggle(conversationId)` starts or stops it; `isPlaying(id)` for the UI.
 */
export function useConversationPlayback() {
  const { api, key } = useVoiceApi();
  const qc = useQueryClient();
  const player = useVoicePlayer();
  const [loadingId, setLoadingId] = React.useState<string | null>(null);
  const keyOf = (id: string) => `conversation-${id}`;

  const toggle = React.useCallback(
    async (conversationId: string) => {
      if (player.activeKey === keyOf(conversationId) && player.status !== "idle") return player.stop();
      setLoadingId(conversationId);
      try {
        const conv = await qc.fetchQuery({ queryKey: key("conversations", "detail", conversationId), queryFn: ({ signal }) => api.get<VoiceConversationDetail>(`/conversations/${conversationId}`, undefined, signal), staleTime: 30_000 });
        let gender: VoiceGender | null = null;
        if (conv.agent) {
          gender = await qc
            .fetchQuery({
              queryKey: key("agents", "voice-gender", conv.agent.id),
              staleTime: 5 * 60_000,
              queryFn: () => agentVoiceGender(api, conv.agent!.id),
            })
            .catch(() => null);
        }
        player.speakLines(keyOf(conversationId), transcriptLines(conv, gender));
      } catch {
        toast.error("Couldn't load the transcript to play.");
      } finally {
        setLoadingId(null);
      }
    },
    [api, key, player, qc],
  );

  return {
    toggle,
    isPlaying: (id: string | null | undefined) => !!id && player.activeKey === keyOf(id) && player.status === "playing",
    isLoading: (id: string | null | undefined) => !!id && loadingId === id,
    stop: player.stop,
  };
}
