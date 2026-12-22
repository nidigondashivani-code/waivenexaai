import * as React from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation } from "@/shared/services/hooks/use-api-mutation";
import type { ListQuery, Paginated } from "@/shared/models/types";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import type { CallEngineConfig, VoiceCall } from "@/features/voice-platform/shared/models/types";
import type { LiveCallBoard, OutboundCallInput, SimulateInboundInput, SimulateInboundResult, VoiceCallDetail } from "@/features/voice-platform/call-engine/models/types";

export interface CallListQuery extends ListQuery {
  status?: string;
  direction?: string;
  agentId?: string;
  sentiment?: string;
  from?: string;
  to?: string;
}

export function useCalls(query: CallListQuery) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("calls", "list", query),
    queryFn: () => api.get<Paginated<VoiceCall>>("/calls", query as Record<string, unknown>),
    placeholderData: keepPreviousData,
  });
}

export function useCall(id: string | null) {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("calls", "detail", id),
    queryFn: () => api.get<VoiceCallDetail>(`/calls/${id}`),
    enabled: !!id,
    refetchInterval: 10_000,
  });
}

/** Live board; polls every 5 s (statuses advance on the server as time passes). */
export function useLiveBoard() {
  const { api, key } = useVoiceApi();
  return useQuery({
    queryKey: key("calls", "live"),
    queryFn: () => api.get<LiveCallBoard>("/calls/live"),
    refetchInterval: 5_000,
  });
}

export function useCallEngineConfig() {
  const { api, key } = useVoiceApi();
  return useQuery({ queryKey: key("calls", "config"), queryFn: () => api.get<CallEngineConfig>("/calls/config") });
}

export function useCallMutations() {
  const { api, key, organizationId } = useVoiceApi();
  const invalidate = [key("calls"), key("dashboard"), key("conversations"), key("recordings"), key("analytics"), [organizationId, "credits"]];
  return {
    outbound: useApiMutation<OutboundCallInput, VoiceCall>({
      mutationFn: (body) => api.post<VoiceCall>("/calls/outbound", body),
      invalidate,
      success: (c) => (c.status === "SCHEDULED" ? `Call to ${c.customer.name} scheduled` : `Dialing ${c.customer.name}…`),
    }),
    simulate: useApiMutation<SimulateInboundInput, SimulateInboundResult>({
      mutationFn: (body) => api.post<SimulateInboundResult>("/calls/simulate-inbound", body),
      invalidate,
    }),
    transfer: useApiMutation<{ id: string; target: string }, VoiceCallDetail>({
      mutationFn: ({ id, target }) => api.post<VoiceCallDetail>(`/calls/${id}/transfer`, { target }),
      invalidate,
      success: (c) => `Call transferred to ${c.transferredTo}`,
    }),
    end: useApiMutation<string, VoiceCallDetail>({
      mutationFn: (id) => api.post<VoiceCallDetail>(`/calls/${id}/end`),
      invalidate,
      success: "Call ended",
    }),
    retry: useApiMutation<string, VoiceCallDetail>({
      mutationFn: (id) => api.post<VoiceCallDetail>(`/calls/${id}/retry`),
      invalidate,
      success: (c) => `Retrying (attempt ${c.attempts})`,
    }),
    saveConfig: useApiMutation<CallEngineConfig, CallEngineConfig>({
      mutationFn: (body) => api.put<CallEngineConfig>("/calls/config", body),
      invalidate: [key("calls", "config")],
      success: "Call engine settings saved",
    }),
  };
}

/** Current time, re-rendering every `ms` (live timers). */
export function useNow(ms = 1000) {
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
