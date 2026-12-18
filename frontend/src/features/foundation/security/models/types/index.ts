import type { UserSummary } from "@/shared/models/types";

export const LOGIN_METHODS = ["password", "google", "microsoft", "github", "sso"] as const;
export type LoginMethod = (typeof LOGIN_METHODS)[number];

export const LOGIN_METHOD_LABELS: Record<LoginMethod, string> = {
  password: "Email and password",
  google: "Google",
  microsoft: "Microsoft",
  github: "GitHub",
  sso: "Single sign-on (SSO)",
};

export interface SecuritySettings {
  organizationId: string;
  require2fa: boolean;
  passwordMinLength: number;
  passwordRequireUpper: boolean;
  passwordRequireLower: boolean;
  passwordRequireNumber: boolean;
  passwordRequireSymbol: boolean;
  passwordExpiryDays: number | null;
  sessionTimeoutMinutes: number | null;
  maxSessionsPerUser: number | null;
  allowedDomains: string[];
  ipAllowlist: string[];
  allowedLoginMethods: LoginMethod[];
  ssoEnabled: boolean;
  ssoProtocol: "oidc" | "saml" | null;
  ssoIssuer: string | null;
  ssoClientId: string | null;
  ssoClientSecretSet: boolean;
  ssoMetadataUrl: string | null;
  ssoAutoProvision: boolean;
  ssoEnforced: boolean;
  updatedAt: string | null;
  /** The caller's IP as the API sees it */
  currentIp?: string | null;
  /** Redirect URI to register with the identity provider */
  ssoRedirectUri?: string;
  /** Where members start SSO sign-in (bookmark / share) */
  ssoSignInUrl?: string | null;
}

export interface SecurityScoreFactor {
  key: string;
  label: string;
  passed: boolean;
  weight: number;
  hint: string;
}

export interface SecurityScore {
  score: number;
  factors: SecurityScoreFactor[];
}

export interface BlockedIp {
  id: string;
  cidr: string;
  reason: string | null;
  expiresAt: string | null;
  createdAt: string;
  createdBy: UserSummary | null;
  active: boolean;
}

export interface MemberSession {
  id: string;
  user: UserSummary | null;
  ip: string | null;
  userAgent: string | null;
  browser: string | null;
  os: string | null;
  device: "desktop" | "mobile" | "tablet" | "bot" | "unknown";
  deviceLabel: string;
  rememberMe: boolean;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export interface LoginEvent {
  id: string;
  user: UserSummary | null;
  email: string | null;
  success: boolean;
  method: string | null;
  reason: string | null;
  ip: string | null;
  deviceLabel: string | null;
  device: string;
  createdAt: string;
}

export interface OidcDiscovery {
  issuer: string;
  discoveryUrl: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint: string | null;
  jwksUri: string | null;
  scopesSupported: string[];
}
