import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useCan, useOrg, qk, type ListQuery, type Paginated, type SystemRole } from "@/shared";
import type { BulkResult, ImportSummary, Member, MemberDetail } from "@/features/organization/users/models/types";
import type { CreateUserValues, EditUserValues, InviteValues } from "@/features/organization/users/models/schemas";

const MODULE = "users";

/** Data access for the Users module (members of the active organization). */
export function useUsers(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: ({ signal }) => api.get<Paginated<Member>>("/users", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useUser(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", id),
    queryFn: () => api.get<MemberDetail>(`/users/${id}`),
    enabled: !!id,
  });
}

interface Option {
  value: string;
  label: string;
}

/**
 * Departments, teams and custom roles for filters and pickers. Each list is only requested when the
 * caller may read it; a failing list simply yields no options.
 */
export function useUserFilterOptions() {
  const { organizationId, api } = useOrg();
  const canDepts = useCan("department:read");
  const canTeams = useCan("team:read");
  const canRoles = useCan("role:read");
  const departments = useQuery({
    queryKey: qk(organizationId, "departments", "options"),
    queryFn: () => api.get<Paginated<{ id: string; name: string }>>("/departments", { page: 1, pageSize: 100, sort: "name", order: "asc" }),
    enabled: canDepts,
    staleTime: 60_000,
  });
  const teams = useQuery({
    queryKey: qk(organizationId, "teams", "options"),
    queryFn: () => api.get<Paginated<{ id: string; name: string }>>("/teams", { page: 1, pageSize: 100, sort: "name", order: "asc" }),
    enabled: canTeams,
    staleTime: 60_000,
  });
  const roles = useQuery({
    queryKey: qk(organizationId, "roles", "options"),
    queryFn: () => api.get<{ custom: { id: string; name: string; color: string; permissions: string[] }[] }>("/roles"),
    enabled: canRoles,
    staleTime: 60_000,
  });
  const toOptions = (rows?: { id: string; name: string }[]): Option[] => (rows ?? []).map((r) => ({ value: r.id, label: r.name }));
  return {
    departments: toOptions(departments.data?.items),
    canReadDepartments: canDepts,
    departmentQuery: departments,
    noDepartments: departments.isSuccess && departments.data.total === 0,
    teams: toOptions(teams.data?.items),
    customRoles: toOptions(roles.data?.custom),
    customRoleDetails: roles.data?.custom ?? [],
  };
}

/** Creates the usual departments of a new organization (Sales, Marketing …), one request each. */
export function useStarterDepartments() {
  const { organizationId, api } = useOrg();
  return useApiMutation<readonly string[], number>({
    mutationFn: async (names) => {
      for (const name of names) await api.post("/departments", { name });
      return names.length;
    },
    invalidate: [qk(organizationId, "departments")],
    success: (n) => `${n} departments added`,
  });
}

export function useUserMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    invite: useApiMutation<InviteValues, Member>({
      mutationFn: (body) => api.post("/users/invite", body),
      invalidate,
      success: (m) => `Invitation sent to ${m.email}`,
    }),
    create: useApiMutation<Omit<CreateUserValues, "setPassword">, Member>({
      mutationFn: (body) => api.post("/users", body),
      invalidate,
      success: (m) => `${m.name} added`,
    }),
    update: useApiMutation<{ id: string; body: Partial<EditUserValues> }, Member>({
      mutationFn: ({ id, body }) => api.patch(`/users/${id}`, body),
      invalidate,
      success: "Profile updated",
    }),
    changeRole: useApiMutation<{ id: string; role: SystemRole }, Member>({
      mutationFn: ({ id, role }) => api.patch(`/users/${id}/role`, { role }),
      invalidate,
      success: (m) => `${m.name} is now ${m.roleName}`,
    }),
    setCustomRoles: useApiMutation<{ id: string; roleIds: string[] }, Member>({
      mutationFn: ({ id, roleIds }) => api.put(`/users/${id}/roles`, { roleIds }),
      invalidate,
      success: "Custom roles updated",
    }),
    setTeams: useApiMutation<{ id: string; teamIds: string[] }, Member>({
      mutationFn: ({ id, teamIds }) => api.put(`/users/${id}/teams`, { teamIds }),
      invalidate: [...invalidate, qk(organizationId, "teams")],
      success: "Teams updated",
    }),
    deactivate: useApiMutation<Member, Member>({
      mutationFn: (m) => api.post(`/users/${m.id}/deactivate`),
      invalidate,
      success: (m) => `${m.name} deactivated`,
    }),
    reactivate: useApiMutation<Member, Member>({
      mutationFn: (m) => api.post(`/users/${m.id}/reactivate`),
      invalidate,
      success: (m) => `${m.name} reactivated`,
    }),
    bulkDeactivate: useApiMutation<string[], { results: BulkResult[] }>({
      mutationFn: (userIds) => api.post("/users/bulk/deactivate", { userIds }),
      invalidate,
    }),
    remove: useApiMutation<Member, void>({
      mutationFn: (m) => api.delete(`/users/${m.id}`),
      invalidate,
      success: (_r, m) => `${m.name} removed from the organization`,
    }),
    resendInvite: useApiMutation<Member, { expiresAt: string }>({
      mutationFn: (m) => api.post(`/users/${m.id}/invitation/resend`),
      invalidate,
      success: (_r, m) => `New invitation sent to ${m.email}`,
    }),
    revokeInvite: useApiMutation<Member, void>({
      mutationFn: (m) => api.delete(`/users/${m.id}/invitation`),
      invalidate,
      success: (_r, m) => `Invitation for ${m.email} revoked`,
    }),
    passwordReset: useApiMutation<Member, { message: string }>({
      mutationFn: (m) => api.post(`/users/${m.id}/password-reset`),
      success: (r) => r.message,
    }),
    importCsv: useApiMutation<File, ImportSummary>({
      mutationFn: (file) => api.upload("/users/import", file),
      invalidate,
    }),
  };
}

/** Server-side CSV export with the current filters. */
export function useExportUsers() {
  const { api } = useOrg();
  return (query: Record<string, unknown>) => {
    const { page: _p, pageSize: _s, ...filters } = query;
    return api.download("/users/export", `members-${new Date().toISOString().slice(0, 10)}.csv`, filters);
  };
}
