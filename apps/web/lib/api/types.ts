/** Shapes returned by services/authentication-service (see its README / Swagger at /docs). */

export interface PublicUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface OtpInfo {
  expiresInSeconds: number;
  resendAvailableInSeconds: number;
}

export interface RegisterResponse {
  user: PublicUser;
  verificationRequired: true;
  otp: OtpInfo;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  user: PublicUser;
  session: { id: string; expiresAt: string; rememberMe: boolean };
}

export type Role = "OWNER" | "ADMIN" | "MANAGER" | "MEMBER" | "VIEWER";

export interface Membership {
  id: string;
  role: Role;
  permissions: string[];
  organization: { id: string; name: string; slug: string };
  createdAt: string;
}

export interface MeResponse {
  user: PublicUser;
  memberships: Membership[];
}

export interface Session {
  id: string;
  userAgent: string | null;
  ip: string | null;
  rememberMe: boolean;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  current: boolean;
}

export type PasswordCheck = "minLength" | "maxLength" | "lowercase" | "uppercase" | "digit" | "symbol" | "notCommon" | "notContainsEmail";

export interface PasswordStrengthResponse {
  score: 0 | 1 | 2 | 3 | 4;
  label: "very-weak" | "weak" | "fair" | "strong" | "very-strong";
  valid: boolean;
  checks: Record<PasswordCheck, boolean>;
  feedback: { warning: string | null; suggestions: string[] };
  entropyBits: number;
}

export type OAuthProvider = "google" | "microsoft" | "github";

export type OrganizationSize = "SIZE_1_10" | "SIZE_11_50" | "SIZE_51_200" | "SIZE_201_1000" | "SIZE_1001_PLUS";

export interface Organization {
  id: string;
  name: string;
  slug: string;
  size: OrganizationSize | null;
  industry: string | null;
  role: Role;
  permissions: string[];
  createdAt: string;
}

export interface Workspace {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  createdAt?: string;
}

export interface Localization {
  country: string | null;
  countryName: string | null;
  timezone: string;
  currency: string;
  defaultLanguage: string;
  languages: string[];
}

/** Reference data for the region pickers (GET /reference/*). */
export interface Country { code: string; name: string }
export interface TimeZone { code: string; offset: string; label: string }
export interface Currency { code: string; name: string; symbol: string }
export interface Language { code: string; name: string; nativeName: string; rtl: boolean }

export interface ApiErrorBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string | null;
  code?: string;
  details?: Record<string, unknown>;
}
