import type { UserSummary } from "../shared/types";

export type ApiKeyStatus = "ACTIVE" | "REVOKED" | "EXPIRED";
export type ApiKeyKind = "ORGANIZATION" | "PERSONAL";

/** Mirrors `toApiKeyView` (services/authentication-service/src/foundation/apikeys). Never contains the secret. */
export interface ApiKey {
  id: string;
  kind: ApiKeyKind;
  name: string;
  description: string | null;
  /** First 12 characters of the key, safe to display. */
  prefix: string;
  scopes: string[];
  status: ApiKeyStatus;
  expiresAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  usageCount: number;
  revokedAt: string | null;
  createdBy: UserSummary | null;
  createdAt: string;
  updatedAt: string;
}

/** Create / regenerate response: `key` is shown once and never retrievable again. */
export interface ApiKeyWithSecret {
  apiKey: ApiKey;
  key: string;
}

export interface ScopeOption {
  key: string;
  name: string;
  description: string | null;
  module: string;
  custom: boolean;
}

export interface ScopeGroup {
  module: string;
  scopes: ScopeOption[];
}

export interface ApiRequestRow {
  id: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface ApiKeyUsage {
  apiKeyId: string;
  totals: { requests: number; errors: number; errorRate: number; allTime: number; lastUsedAt: string | null };
  daily: { date: string; count: number; errors: number }[];
  recent: ApiRequestRow[];
}
