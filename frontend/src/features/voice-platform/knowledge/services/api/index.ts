import { useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { retrieveKnowledgeContext } from "@/features/knowledge-platform/services/api";
import type { Paginated } from "@/shared/models/types";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { KnowledgeSourceType, VoiceKnowledgeSource } from "@/features/voice-platform/shared/models/types";
import type { KnowledgeSearchResponse } from "@/features/voice-platform/knowledge/models/constants";

export interface KnowledgeSourceInput {
  name: string;
  type: KnowledgeSourceType;
  description?: string;
  config: Record<string, string>;
  agentIds?: string[];
  departmentId?: string | null;
}

/** Every knowledge source of the organization (lists are small: filtered on the client by type). */
export function useKnowledgeSources() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("knowledge", "list"),
    queryFn: ({ signal }) => api.get<Paginated<VoiceKnowledgeSource>>("/knowledge", { page: 1, pageSize: 100, sort: "name", order: "asc" }, signal),
    placeholderData: (data, previous) => previous?.queryKey[0] === key()[0] ? data : undefined,
  });
}

/** Searches the source's knowledge base; sources without one are found by their tag. */
export function useKnowledgeSearch(id: string | null, q: string, baseId?: string) {
  const { key } = useVoiceApi();
  const { organizationId } = useOrg();
  return useQuery({
    queryKey: key("knowledge", "search", id, baseId, q),
    queryFn: async (): Promise<KnowledgeSearchResponse> => {
      const response = await retrieveKnowledgeContext(organizationId, { query: q, ...(baseId ? { baseId } : { tag: `voice-source:${id}` }), consumer: "voice", topK: 5 });
      return { query: q, latencyMs: response.latencyMs, results: response.hits.map((hit) => ({
        title: hit.title, snippet: hit.text, score: hit.score, source: hit.sourceUrl ?? hit.title,
      })) };
    },
    enabled: !!id && q.trim().length > 0,
    retry: false,
  });
}

export function useKnowledgeMutations() {
  const { api, key } = useVoiceApi();
  const invalidate = [key("knowledge"), key("agents"), key("sectors")];
  return {
    create: useApiMutation<KnowledgeSourceInput, VoiceKnowledgeSource>({
      mutationFn: (body) => api.post("/knowledge", body),
      invalidate,
      success: (s) => `${s.name} added · ${s.itemLabel} indexed`,
    }),
    sync: useApiMutation<VoiceKnowledgeSource, VoiceKnowledgeSource>({
      mutationFn: (s) => api.post(`/knowledge/${s.id}/sync`),
      invalidate,
      success: (s) => `${s.name} synced · ${s.itemLabel}`,
    }),
    setAgents: useApiMutation<{ id: string; agentIds: string[] }, VoiceKnowledgeSource>({
      mutationFn: ({ id, agentIds }) => api.put(`/knowledge/${id}/agents`, { agentIds }),
      invalidate,
      success: (s) => `${s.name}: ${s.agentIds.length} agent${s.agentIds.length === 1 ? "" : "s"} connected`,
    }),
    remove: useApiMutation<VoiceKnowledgeSource, { success: boolean }>({
      mutationFn: (s) => api.delete(`/knowledge/${s.id}`),
      invalidate,
      success: (_r, s) => `${s.name} deleted`,
    }),
  };
}
