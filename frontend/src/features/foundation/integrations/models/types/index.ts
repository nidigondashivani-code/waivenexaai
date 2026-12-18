import type { UserSummary } from "@/shared/models/types";

export type IntegrationAuthType = "oauth2" | "api_key" | "basic" | "none";
export type IntegrationStatus = "PENDING" | "CONNECTED" | "ERROR" | "DISCONNECTED";
export type IntegrationCategory = "Productivity" | "Communication" | "Meetings" | "Messaging" | "Payments" | "CRM" | "Developer";

export const INTEGRATION_CATEGORIES: IntegrationCategory[] = ["Productivity", "Communication", "Meetings", "Messaging", "Payments", "CRM", "Developer"];

export interface IntegrationField {
  key: string;
  label: string;
  type: "text" | "password" | "url" | "email";
  required: boolean;
  /** Secret fields are never returned by the API; the UI shows the masked hint instead. */
  secret: boolean;
  placeholder?: string;
  help?: string;
}

export interface IntegrationConnection {
  id: string;
  status: IntegrationStatus;
  accountLabel: string | null;
  scopes: string[];
  /** Non-secret field values, e.g. `{ baseUrl }`. */
  config: Record<string, string>;
  /** Masked secret fields, e.g. `{ secretKey: "sk_t••••4242" }`. */
  credentialHints: Record<string, string>;
  connectedBy: UserSummary | null;
  connectedAt: string | null;
  tokenExpiresAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntegrationProvider {
  key: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  authType: IntegrationAuthType;
  fields: IntegrationField[];
  scopes: string[];
  docsUrl: string;
  brandColor: string;
  /** oauth2 only: false when the server is missing INTEGRATION_<KEY>_CLIENT_ID / _CLIENT_SECRET. */
  oauthConfigured: boolean;
  supportsTest: boolean;
  /** null = never connected. */
  connection: IntegrationConnection | null;
}

export interface IntegrationListQuery {
  search?: string;
  category?: IntegrationCategory;
}

export type ConnectIntegrationBody = {
  fields: Record<string, string>;
  accountLabel?: string;
};

export interface ReconnectResult {
  authorizeUrl: string | null;
  provider: IntegrationProvider;
}

/** Credentials are stored (and can be tested / reconnected) unless never connected or disconnected. */
export const hasCredentials = (p: IntegrationProvider) => !!p.connection && p.connection.status !== "DISCONNECTED";

/** True when connecting goes through the provider's OAuth consent screen. */
export const isOAuth = (p: IntegrationProvider) => p.authType === "oauth2";

/** oauth2 providers without form fields need server-side client credentials. */
export const oauthBlocked = (p: IntegrationProvider) => isOAuth(p) && p.fields.length === 0 && !p.oauthConfigured;

/** Server env var prefix for an OAuth provider, e.g. `microsoft-teams` → `INTEGRATION_MICROSOFT_TEAMS`. */
export const oauthEnvPrefix = (key: string) => `INTEGRATION_${key.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}`;
