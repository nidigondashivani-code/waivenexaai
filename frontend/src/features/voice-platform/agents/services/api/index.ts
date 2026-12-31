import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import { ApiError, tokenStore } from "@/services/api/client";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { AgentReply, AgentTestResult, Paginated, VoiceAgent, VoiceAgentInput, VoiceKnowledgeSource, VoiceWorkflow } from "@/features/voice-platform/shared/models/types";
import type { AgentReadiness, AgentTestKind } from "@/features/voice-platform/agents/models/constants";

/** Data access for voice agents (React Query over `/voice/agents`). */
export function useAgents(query: Record<string, string | number | undefined>) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("agents", "list", query),
    queryFn: ({ signal }) => api.get<Paginated<VoiceAgent>>("/agents", query, signal),
    placeholderData: (data, previous) => previous?.queryKey[0] === key()[0] ? data : undefined,
  });
}

export interface AgentSummary {
  total: number;
  live: number;
  callsToday: number;
  called: number;
  success: number;
  csat: number;
}

export function useAgentSummary(enabled: boolean) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("agents", "summary"),
    queryFn: ({ signal }) => api.get<AgentSummary>("/agents/summary", undefined, signal),
    enabled,
  });
}

export function useAgent(id: string | undefined) {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("agents", "detail", id), queryFn: ({ signal }) => api.get<VoiceAgent>(`/agents/${id}`, undefined, signal), enabled: !!id });
}

export function useAgentReadiness(id: string | undefined) {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("agents", "readiness", id), queryFn: ({ signal }) => api.get<AgentReadiness>(`/agents/${id}/readiness`, undefined, signal), enabled: !!id });
}

/** Knowledge sources and workflows for the builder's pickers. */
export function useKnowledgeOptions() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("knowledge", "list"),
    queryFn: ({ signal }) => api.get<Paginated<VoiceKnowledgeSource>>("/knowledge", { page: 1, pageSize: 100, sort: "name", order: "asc" }, signal),
    select: (d) => d.items,
    staleTime: 30_000,
  });
}

export function useWorkflowOptions() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("workflows", "list"),
    queryFn: ({ signal }) => api.get<Paginated<VoiceWorkflow>>("/workflows", { page: 1, pageSize: 100, sort: "name", order: "asc" }, signal),
    select: (d) => d.items,
    staleTime: 30_000,
  });
}

/** One turn of a test conversation. The agent answers exactly as it would on a channel. */
export function useAgentReply() {
  const { api, key } = useVoiceApi();
  return useApiMutation<{ id: string; message: string; history: { role: "user" | "assistant"; content: string }[]; speak: boolean; sessionId?: string }, AgentReply>({
    mutationFn: ({ id, ...body }) => api.post(`/agents/${id}/respond`, body),
    onError: error => error.code === "LLM_PROVIDER_BILLING" || (error.status === 402 && error.code === "LLM_UPSTREAM"),
    invalidate: [key("conversations")],
  });
}

// A timed-out write may already have committed. Never retry it automatically.
async function writeDraft(send: (signal: AbortSignal) => Promise<VoiceAgent>) {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 20_000);
  try {
    const result = await send(controller.signal);
    if (!result?.id) throw new ApiError(0, null);
    return result;
  } catch (error) {
    if (controller.signal.aborted || (error instanceof ApiError && error.status === 0)) {
      throw new ApiError(0, { message: "Save could not be confirmed. Check All agents before trying again." });
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export function useAgentMutations(opts: { onError?: (e: ApiError) => boolean | void } = {}) {
  const { api, key } = useVoiceApi();
  const client = useQueryClient();
  const session = tokenStore.version();
  function saved(agent: VoiceAgent, created: boolean, changes: VoiceAgentInput) {
    if (session !== tokenStore.version()) return;
    const detail = key("agents", "detail", agent.id);
    void client.cancelQueries({ queryKey: detail });
    client.setQueryData(detail, agent);
    if (created) {
      // Show the acknowledged draft on the default page while the server restores sort order.
      const first = key("agents", "list", { page: 1, pageSize: 24, sort: "status", order: "asc" });
      client.setQueryData<Paginated<VoiceAgent>>(first, old => {
        if (!old || old.items.some(row => row.id === agent.id)) return old;
        const total = old.total + 1;
        return { ...old, total, pageCount: Math.ceil(total / old.pageSize), items: [agent, ...old.items].slice(0, old.pageSize) };
      });
    }
    const changed = [key("agents", "list"), key("agents", "readiness", agent.id)];
    if (created || changes.avatar !== undefined || changes.name !== undefined || changes.role !== undefined || changes.template !== undefined) changed.push(key("agents", "options"));
    if (created || changes.departmentId !== undefined) {
      changed.push(key("agents", "summary"));
      void client.invalidateQueries({ queryKey: key("sectors"), refetchType: "none" });
    }
    if (changes.knowledge) changed.push(key("knowledge"));
    if (changes.workflow) changed.push(key("workflows"));
    if (created || changes.languages || changes.departmentId !== undefined) changed.push(key("dashboard"));
    for (const queryKey of changed) void client.invalidateQueries({ queryKey });
  }
  // Agent changes move links on knowledge sources and workflows too.
  const invalidate = [key("agents"), key("knowledge"), key("workflows"), key("dashboard"), key("sectors")];
  return {
    create: useApiMutation<VoiceAgentInput & { name: string }, VoiceAgent>({
      mutationFn: (body) => writeDraft(signal => api.post("/agents", body, signal)),
      onSuccess: (agent, body) => saved(agent, true, body),
      success: (a) => `${a.name} created as a draft`,
      onError: opts.onError,
    }),
    update: useApiMutation<{ id: string; body: VoiceAgentInput; silent?: boolean }, VoiceAgent>({
      mutationFn: ({ id, body }) => writeDraft(signal => api.patch(`/agents/${id}`, body, signal)),
      onSuccess: (agent, { body }) => saved(agent, false, body),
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
