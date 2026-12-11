import { request } from "./client";
import type {
  AuthResponse,
  MeResponse,
  OAuthProvider,
  Organization,
  OrganizationSize,
  PasswordStrengthResponse,
  RegisterResponse,
  Session,
  Workspace,
} from "./types";

export const authApi = {
  register: (body: { name: string; email: string; password: string }) =>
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
    request<AuthResponse>("/auth/login", { method: "POST", body, auth: false }),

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
};
