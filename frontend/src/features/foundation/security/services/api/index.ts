import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { BlockedIp, LoginEvent, MemberSession, OidcDiscovery, SecurityScore, SecuritySettings } from "@/features/foundation/security/models/types";

const MODULE = "security";

/** Data access for Security (organization policies, sessions, login history, score). */
export function useSecuritySettings() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "settings"), queryFn: () => api.get<SecuritySettings>("/security/settings") });
}

export function useSecurityScore() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "score"), queryFn: () => api.get<SecurityScore>("/security/score") });
}

export function useBlockedIps() {
  const { organizationId, api } = useOrg();
  return useQuery({ queryKey: qk(organizationId, MODULE, "blocked-ips"), queryFn: () => api.get<{ items: BlockedIp[] }>("/security/blocked-ips") });
}

export function useMemberSessions(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "sessions", query),
    queryFn: ({ signal }) => api.get<Paginated<MemberSession>>("/security/sessions", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useLoginHistory(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "login-history", query),
    queryFn: ({ signal }) => api.get<Paginated<LoginEvent>>("/security/login-history", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export type AuthenticationPolicyInput = Partial<
  Pick<
    SecuritySettings,
    | "require2fa"
    | "passwordMinLength"
    | "passwordRequireUpper"
    | "passwordRequireLower"
    | "passwordRequireNumber"
    | "passwordRequireSymbol"
    | "passwordExpiryDays"
    | "sessionTimeoutMinutes"
    | "maxSessionsPerUser"
    | "allowedLoginMethods"
  >
>;

export type SsoInput = {
  protocol: "oidc";
  issuer: string;
  clientId: string;
  clientSecret?: string;
  enabled: boolean;
  autoProvision: boolean;
  enforced?: boolean;
};

export function useSecurityMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    updateAuthentication: useApiMutation<AuthenticationPolicyInput, SecuritySettings>({
      mutationFn: (body) => api.patch("/security/authentication", body),
      invalidate,
      success: "Authentication policy saved",
      onError: () => true,
    }),
    updateIpAllowlist: useApiMutation<string[], SecuritySettings>({
      mutationFn: (ipAllowlist) => api.put("/security/ip-allowlist", { ipAllowlist }),
      invalidate,
      success: "IP allowlist saved",
      onError: () => true,
    }),
    updateDomains: useApiMutation<string[], SecuritySettings>({
      mutationFn: (allowedDomains) => api.put("/security/domains", { allowedDomains }),
      invalidate,
      success: "Allowed domains saved",
      onError: () => true,
    }),
    updateSso: useApiMutation<SsoInput, { settings: SecuritySettings; discovery: OidcDiscovery }>({
      mutationFn: (body) => api.put("/security/sso", body),
      invalidate,
      success: "Single sign-on saved",
      onError: () => true,
    }),
    testSso: useApiMutation<void, OidcDiscovery>({
      mutationFn: () => api.post("/security/sso/test"),
      success: "Your identity provider answered correctly",
    }),
    removeSso: useApiMutation<void, SecuritySettings>({
      mutationFn: () => api.delete("/security/sso"),
      invalidate,
      success: "Single sign-on removed",
    }),
    blockIp: useApiMutation<{ cidr: string; reason?: string | null; expiresAt?: string | null }, BlockedIp>({
      mutationFn: (body) => api.post("/security/blocked-ips", body),
      invalidate,
      success: (b) => `${b.cidr} blocked`,
      onError: () => true,
    }),
    unblockIp: useApiMutation<BlockedIp, { success: boolean }>({
      mutationFn: (b) => api.delete(`/security/blocked-ips/${b.id}`),
      invalidate,
      success: (_r, b) => `${b.cidr} unblocked`,
    }),
    revokeSession: useApiMutation<MemberSession, { success: boolean }>({
      mutationFn: (s) => api.delete(`/security/sessions/${s.id}`),
      invalidate,
      success: "Session signed out",
    }),
    revokeAllForUser: useApiMutation<{ userId: string; name: string }, { revokedCount: number }>({
      mutationFn: ({ userId }) => api.post("/security/sessions/revoke-all", { userId }),
      invalidate,
      success: (r, v) => `Signed ${v.name} out of ${r.revokedCount} session${r.revokedCount === 1 ? "" : "s"}`,
    }),
  };
}
