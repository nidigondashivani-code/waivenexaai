import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import type { Paginated } from "@/shared/models/types";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { VoiceWorkflow, WorkflowRunTrace } from "@/features/voice-platform/shared/models/types";

export type WorkflowInput = Partial<Pick<VoiceWorkflow, "name" | "description" | "status" | "steps" | "agentIds">>;

export function useWorkflows() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("workflows", "list"),
    queryFn: () => api.get<Paginated<VoiceWorkflow>>("/workflows", { page: 1, pageSize: 100, sort: "name", order: "asc" }),
    placeholderData: keepPreviousData,
  });
}

export function useWorkflowMutations() {
  const { api, key } = useVoiceApi();
  const invalidate = [key("workflows"), key("agents")];
  return {
    create: useApiMutation<WorkflowInput, VoiceWorkflow>({
      mutationFn: (body) => api.post("/workflows", body),
      invalidate,
      success: (w) => `${w.name} created`,
    }),
    update: useApiMutation<{ id: string; body: WorkflowInput }, VoiceWorkflow>({
      mutationFn: ({ id, body }) => api.patch(`/workflows/${id}`, body),
      invalidate,
      success: (w) => `${w.name} saved`,
    }),
    duplicate: useApiMutation<VoiceWorkflow, VoiceWorkflow>({
      mutationFn: (w) => api.post(`/workflows/${w.id}/duplicate`),
      invalidate,
      success: (w) => `${w.name} created`,
    }),
    remove: useApiMutation<VoiceWorkflow, { success: boolean }>({
      mutationFn: (w) => api.delete(`/workflows/${w.id}`),
      invalidate,
      success: (_r, w) => `${w.name} deleted`,
    }),
    test: useApiMutation<{ id: string; input: string }, WorkflowRunTrace>({
      mutationFn: ({ id, input }) => api.post(`/workflows/${id}/test`, { input }),
      invalidate: [key("workflows")],
    }),
  };
}
