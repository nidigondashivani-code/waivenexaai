import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import type { ApiError } from "@/services/api/client";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { AgentReply, AgentTestResult, Paginated, VoiceAgent, VoiceAgentInput, VoiceKnowledgeSource, VoiceWorkflow } from "@/features/voice-platform/shared/models/types";
import type { AgentReadiness, AgentTestKind } from "@/features/voice-platform/agents/models/constants";

/** Data access for voice agents (React Query over `/voice/agents`). */
export function useAgents(query: Record<string, string | number | undefined>) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("agents", "list", query),
    queryFn: () => api.get<Paginated<VoiceAgent>>("/agents", query),
    placeholderData: keepPreviousData,
  });
}

export function useAgent(id: string | undefined) {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("agents", "detail", id), queryFn: () => api.get<VoiceAgent>(`/agents/${id}`), enabled: !!id });
}

export function useAgentReadiness(id: string | undefined) {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("agents", "readiness", id), queryFn: () => api.get<AgentReadiness>(`/agents/${id}/readiness`), enabled: !!id });
}

/** Knowledge sources and workflows for the builder's pickers. */
export function useKnowledgeOptions() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("knowledge", "list"),
    queryFn: () => api.get<Paginated<VoiceKnowledgeSource>>("/knowledge", { page: 1, pageSize: 100, sort: "name", order: "asc" }),
    select: (d) => d.items,
    staleTime: 30_000,
  });
}

export function useWorkflowOptions() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("workflows", "list"),
    queryFn: () => api.get<Paginated<VoiceWorkflow>>("/workflows", { page: 1, pageSize: 100, sort: "name", order: "asc" }),
    select: (d) => d.items,
    staleTime: 30_000,
  });
}

/** One turn of a test conversation. The agent answers exactly as it would on a channel. */
export function useAgentReply() {
  const { api } = useVoiceApi();
  return useApiMutation<{ id: string; message: string; history: { role: "user" | "assistant"; content: string }[]; speak: boolean }, AgentReply>({
    mutationFn: ({ id, ...body }) => api.post(`/agents/${id}/respond`, body),
  });
}

export function useAgentMutations(opts: { onError?: (e: ApiError) => boolean | void } = {}) {
  const { api, key } = useVoiceApi();
  // Agent changes move links on knowledge sources and workflows too.
  const invalidate = [key("agents"), key("knowledge"), key("workflows"), key("dashboard"), key("sectors")];
  return {
    create: useApiMutation<VoiceAgentInput & { name: string }, VoiceAgent>({
      mutationFn: (body) => api.post("/agents", body),
      invalidate,
      success: (a) => `${a.name} created as a draft`,
      onError: opts.onError,
    }),
    update: useApiMutation<{ id: string; body: VoiceAgentInput; silent?: boolean }, VoiceAgent>({
      mutationFn: ({ id, body }) => api.patch(`/agents/${id}`, body),
      invalidate,
      onError: opts.onError,
    }),
    test: useApiMutation<{ id: string; kind: AgentTestKind; concurrency?: number }, AgentTestResult>({
      mutationFn: ({ id, kind, concurrency }) => api.post(`/agents/${id}/test`, { kind, concurrency }),
      invalidate: [key("agents")],
    }),
    publish: useApiMutation<VoiceAgent, VoiceAgent>({
      mutationFn: (a) => api.post(`/agents/${a.id}/publish`),
      invalidate,
      onError: opts.onError,
    }),
    pause: useApiMutation<VoiceAgent, VoiceAgent>({
      mutationFn: (a) => api.post(`/agents/${a.id}/pause`),
      invalidate,
      success: (a) => `${a.name} paused`,
    }),
    duplicate: useApiMutation<VoiceAgent, VoiceAgent>({
      mutationFn: (a) => api.post(`/agents/${a.id}/duplicate`),
      invalidate,
      success: (a) => `${a.name} created`,
    }),
    remove: useApiMutation<VoiceAgent, { success: boolean }>({
      mutationFn: (a) => api.delete(`/agents/${a.id}`),
      invalidate,
      success: (_r, a) => `${a.name} deleted`,
    }),
  };
}
