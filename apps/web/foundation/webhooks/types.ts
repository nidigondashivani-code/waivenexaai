export type WebhookStatus = "ACTIVE" | "PAUSED" | "DISABLED";
export type WebhookBackoff = "FIXED" | "LINEAR" | "EXPONENTIAL";
export type DeliveryStatus = "PENDING" | "RETRYING" | "SUCCEEDED" | "FAILED";

/** Mirrors `toWebhookView` (services/authentication-service/src/foundation/webhooks). Never contains the secret. */
export interface Webhook {
  id: string;
  url: string;
  description: string | null;
  /** Event types, or ["*"] for all events */
  events: string[];
  status: WebhookStatus;
  /** First 12 characters of the signing secret */
  secretPrefix: string;
  maxAttempts: number;
  backoff: WebhookBackoff;
  backoffBaseSeconds: number;
  timeoutMs: number;
  headers: Record<string, string>;
  consecutiveFailures: number;
  lastDeliveryAt: string | null;
  lastSuccessAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDetail extends Webhook {
  stats: { windowDays: number; succeeded: number; failed: number; retrying: number; pending: number };
}

/** Create / rotate response: `secret` is shown once. */
export interface WebhookWithSecret {
  webhook: Webhook;
  secret: string;
}

export interface WebhookEventCatalog {
  wildcard: "*";
  groups: { group: string; events: { type: string; description: string }[] }[];
  signature: { header: string; eventHeader: string; deliveryHeader: string; algorithm: string; format: string };
}

export interface WebhookDelivery {
  id: string;
  webhookId: string;
  webhookUrl: string | null;
  eventId: string;
  event: string;
  status: DeliveryStatus;
  attempts: number;
  responseStatus: number | null;
  durationMs: number | null;
  error: string | null;
  nextAttemptAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookDeliveryDetail extends WebhookDelivery {
  payload: unknown;
  responseBody: string | null;
  request: { method: string; url: string; headers: Record<string, string> };
}
