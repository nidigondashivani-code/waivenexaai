import { useQuery } from "@tanstack/react-query";
import { request } from "@/services/api/client";
import { authApi } from "@/services/api/auth";
import { useApiMutation } from "@/shared";
import type { AccountSecurity, MfaSetup, MfaStatus } from "@/features/authentication/account/models/types";

/** Personal (not organization-scoped) keys: shared by every organization the person switches to. */
const KEY = ["account"] as const;
const securityKey = [...KEY, "security"] as const;
const sessionsKey = [...KEY, "sessions"] as const;

export function useAccountSecurity() {
  return useQuery({ queryKey: securityKey, queryFn: () => request<AccountSecurity>("/auth/security") });
}

export function useMySessions() {
  return useQuery({ queryKey: sessionsKey, queryFn: () => authApi.sessions().then((r) => r.sessions) });
}

export function useAccountMutations() {
  const invalidate = [KEY];
  return {
    changePassword: useApiMutation<{ currentPassword?: string; newPassword: string }, { success: boolean; revokedSessions: number }>({
      mutationFn: (body) => request("/auth/password", { method: "POST", body }),
      invalidate,
      success: (r) =>
        r.revokedSessions > 0
          ? `Password updated. Signed out ${r.revokedSessions} other session${r.revokedSessions === 1 ? "" : "s"}.`
          : "Password updated",
      // Errors are shown inline in the form.
      onError: () => true,
    }),
    setupMfa: useApiMutation<void, MfaSetup>({
      mutationFn: () => request("/auth/mfa/setup", { method: "POST" }),
    }),
    enableMfa: useApiMutation<{ code: string }, { enabled: true; recoveryCodes: string[] }>({
      mutationFn: (body) => request("/auth/mfa/enable", { method: "POST", body }),
      invalidate,
      onError: () => true,
    }),
    disableMfa: useApiMutation<{ password?: string; code?: string; recoveryCode?: string }, { enabled: false }>({
      mutationFn: (body) => request("/auth/mfa/disable", { method: "POST", body }),
      invalidate,
      success: "Two-factor authentication turned off",
      onError: () => true,
    }),
    regenerateCodes: useApiMutation<{ code: string }, { recoveryCodes: string[] }>({
      mutationFn: (body) => request("/auth/mfa/recovery-codes", { method: "POST", body }),
      invalidate,
      onError: () => true,
    }),
    revokeSession: useApiMutation<string, { success: boolean; current: boolean }>({
      mutationFn: (id) => authApi.revokeSession(id),
      invalidate: [sessionsKey],
    }),
    revokeOthers: useApiMutation<void, { revokedCount: number }>({
      mutationFn: () => authApi.revokeOtherSessions(),
      invalidate: [sessionsKey],
      success: (r) => `Signed out of ${r.revokedCount} other session${r.revokedCount === 1 ? "" : "s"}`,
    }),
  };
}

export type { MfaStatus };
