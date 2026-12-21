import { request } from "./client";
import type {
  AuthResponse,
  Country,
  Currency,
  Language,
  Localization,
  TimeZone,
  MeResponse,
  OAuthProvider,
  Organization,
  OrganizationSize,
  PasswordStrengthResponse,
  RegisterResponse,
  Session,
  Workspace,
} from "./types";

const loginPath = () => typeof window !== "undefined" && window.location.pathname === "/platform/login" ? "/platform/auth/login" : "/auth/login";

/** Returned by login instead of tokens when the account has two-factor authentication on. */
export interface MfaChallenge {
  mfaRequired: true;
  mfaToken: string;
  expiresIn: number;
  methods: ("totp" | "recovery_code")[];
}

export const isMfaChallenge = (r: AuthResponse | MfaChallenge): r is MfaChallenge => "mfaRequired" in r && r.mfaRequired === true;

export const authApi = {
  register: (body: { name: string; email: string; password: string; confirmPassword: string; terms: true }) =>
    request<RegisterResponse>("/auth/register", { method: "POST", body, auth: false }),

  verifyEmail: (body: { email: string; code: string }) =>
    request<AuthResponse>("/auth/verify-email", { method: "POST", body, auth: false }),

  resendOtp: (body: { email: string }) =>
    request<{ message: string; resendAvailableInSeconds: number; expiresInSeconds: number }>("/auth/resend-otp", {
      method: "POST",
      body,
      auth: false,
    }),

  login: (body: { email: string; password: string; rememberMe?: boolean }) =>
    request<AuthResponse | MfaChallenge>(loginPath(), { method: "POST", body, auth: false }),

  /** Second sign-in step: a code from the authenticator app or a recovery code. */
  loginMfa: (body: { mfaToken: string; code?: string; recoveryCode?: string }) =>
    request<AuthResponse>("/auth/login/mfa", { method: "POST", body, auth: false }),

  logout: () => request<{ success: boolean }>("/auth/logout", { method: "POST" }),

  me: () => request<MeResponse>("/auth/me"),

  forgotPassword: (body: { email: string }) =>
    request<{ message: string }>("/auth/forgot-password", { method: "POST", body, auth: false }),

  resetPassword: (body: { token: string; password: string }) =>
    request<{ message: string }>("/auth/reset-password", { method: "POST", body, auth: false }),

  passwordStrength: (body: { password: string; email?: string; name?: string }, signal?: AbortSignal) =>
    request<PasswordStrengthResponse>("/auth/password-strength", { method: "POST", body, auth: false, signal }),

  oauthProviders: () => request<{ providers: OAuthProvider[] }>("/auth/oauth/providers", { auth: false }),

  sessions: () => request<{ sessions: Session[] }>("/auth/sessions"),
  revokeSession: (id: string) => request<{ success: boolean; current: boolean }>(`/auth/sessions/${id}`, { method: "DELETE" }),
  revokeOtherSessions: () => request<{ revokedCount: number }>("/auth/sessions/revoke-others", { method: "POST" }),
};

export const orgApi = {
  create: (body: { name: string; slug?: string; size?: OrganizationSize; industry?: string }) =>
    request<Organization>("/organizations", { method: "POST", body }),

  createWorkspace: (organizationId: string, body: { name: string; slug?: string }) =>
    request<Workspace>(`/organizations/${organizationId}/workspaces`, {
      method: "POST",
      body,
      headers: { "x-organization-id": organizationId },
    }),

  listWorkspaces: (organizationId: string) =>
    request<{ workspaces: Workspace[] }>(`/organizations/${organizationId}/workspaces`, { headers: { "x-organization-id": organizationId } }),

  updateLocalization: (
    organizationId: string,
    body: Partial<{ country: string | null; timezone: string; currency: string; defaultLanguage: string; languages: string[] }>,
  ) => request<Localization>(`/organizations/${organizationId}/localization`, { method: "PATCH", body }),
};

/** Public dropdown data, cached by the API for a day. */
export const referenceApi = {
  countries: () => request<Country[]>("/reference/countries", { auth: false }),
  timezones: () => request<TimeZone[]>("/reference/timezones", { auth: false }),
  currencies: () => request<Currency[]>("/reference/currencies", { auth: false }),
  languages: () => request<Language[]>("/reference/languages", { auth: false }),
};
