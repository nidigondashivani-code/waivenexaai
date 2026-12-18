import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { Webhook, WebhookDelivery, WebhookDeliveryDetail, WebhookDetail, WebhookEventCatalog, WebhookWithSecret } from "@/features/developer/webhooks/models/types";

const MODULE = "webhooks";

export type WebhookBody = {
  url: string;
  description?: string | null;
  events: string[];
  status?: Webhook["status"];
  maxAttempts?: number;
  backoff?: Webhook["backoff"];
  backoffBaseSeconds?: number;
  timeoutMs?: number;
  headers?: Record<string, string>;
};

/** Data access for webhook endpoints and their delivery log. */
export function useWebhooks(query: ListQuery, enabled = true) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: ({ signal }) => api.get<Paginated<Webhook>>("/webhooks", query, { signal }),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useWebhook(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", id),
    queryFn: () => api.get<WebhookDetail>(`/webhooks/${id}`),
    enabled: !!id,
  });
}

export function useWebhookEvents(enabled = true) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "events"),
    queryFn: () => api.get<WebhookEventCatalog>("/webhooks/events"),
    staleTime: 10 * 60_000,
    enabled,
  });
}

/** Delivery log; pass `webhookId` in the query to scope it to one endpoint. Polls while open. */
export function useDeliveries(query: ListQuery, enabled = true) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "deliveries", query),
    queryFn: ({ signal }) => api.get<Paginated<WebhookDelivery>>("/webhooks/deliveries", query, { signal }),
    placeholderData: keepPreviousData,
    refetchInterval: 15_000,
    enabled,
  });
}

export function useDelivery(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "delivery", id),
    queryFn: () => api.get<WebhookDeliveryDetail>(`/webhooks/deliveries/${id}`),
    enabled: !!id,
  });
}

export function useWebhookMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    create: useApiMutation<WebhookBody, WebhookWithSecret>({
      mutationFn: (body) => api.post("/webhooks", body),
      invalidate,
      success: "Webhook endpoint added",
    }),
    update: useApiMutation<{ id: string; body: Partial<WebhookBody> }, Webhook>({
      mutationFn: ({ id, body }) => api.patch(`/webhooks/${id}`, body),
      invalidate,
      success: "Webhook updated",
    }),
    rotateSecret: useApiMutation<Webhook, WebhookWithSecret>({
      mutationFn: (w) => api.post(`/webhooks/${w.id}/rotate-secret`),
      invalidate,
      success: "Signing secret rotated",
    }),
    remove: useApiMutation<Webhook, void>({
      mutationFn: (w) => api.delete(`/webhooks/${w.id}`),
      invalidate,
      success: "Webhook deleted",
    }),
    test: useApiMutation<{ id: string; data?: Record<string, unknown> }, WebhookDeliveryDetail>({
      mutationFn: ({ id, data }) => api.post(`/webhooks/${id}/test`, data ? { data } : {}),
      invalidate,
    }),
    redeliver: useApiMutation<WebhookDelivery, WebhookDeliveryDetail>({
      mutationFn: (d) => api.post(`/webhooks/deliveries/${d.id}/redeliver`),
      invalidate,
    }),
  };
}
