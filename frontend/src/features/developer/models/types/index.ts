import type { ApiKeyKind } from "@/features/developer/apikeys/models/types";

/** GET /organizations/:id/developer/overview */
export interface DeveloperOverview {
  organizationId: string;
  apiBaseUrl: string;
  organizationBaseUrl: string;
  docsUrl: string;
  openApiUrl: string;
  authentication: { apiKeyHeader: string; bearer: string; organizationHeader: string };
  counts: { apiKeys: number; personalTokens: number; oauthApps: number; webhooks: number; requests24h: number; errors24h: number };
}

export interface OAuthApp {
  id: string;
  name: string;
  description: string | null;
  homepageUrl: string | null;
  clientId: string;
  redirectUris: string[];
  scopes: string[];
  revokedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Create / rotate response: `clientSecret` is shown once. */
export interface OAuthAppWithSecret {
  app: OAuthApp;
  clientSecret: string;
}

export interface ApiLogRow {
  id: string;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  apiKey: { id: string; name: string; prefix: string; kind: ApiKeyKind } | null;
  createdAt: string;
}
