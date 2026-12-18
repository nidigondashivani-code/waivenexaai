import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useCan, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { Team, TeamDetail } from "@/features/organization/teams/models/types";
import type { TeamValues } from "@/features/organization/teams/models/schemas";

const MODULE = "teams";

/** Data access for the Teams module (React Query over the org-scoped REST API). */
export function useTeams(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: ({ signal }) => api.get<Paginated<Team>>("/teams", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useTeam(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", id),
    queryFn: () => api.get<TeamDetail>(`/teams/${id}`),
    enabled: !!id,
  });
}

/** Department options for the team form and the department filter. */
export function useDepartmentOptions() {
  const { organizationId, api } = useOrg();
  const canRead = useCan("department:read");
  return useQuery({
    queryKey: qk(organizationId, "departments", "options"),
    queryFn: () => api.get<Paginated<{ id: string; name: string }>>("/departments", { page: 1, pageSize: 100, sort: "name", order: "asc" }),
    select: (d) => d.items.map((x) => ({ value: x.id, label: x.name })),
    enabled: canRead,
    staleTime: 60_000,
  });
}

export function useTeamMutations() {
  const { organizationId, api } = useOrg();
  // Department team counts change with teams.
  const invalidate = [qk(organizationId, MODULE), qk(organizationId, "departments")];
  return {
    create: useApiMutation<TeamValues, Team>({
      mutationFn: (body) => api.post("/teams", body),
      invalidate,
      success: (t) => `${t.name} created`,
    }),
    update: useApiMutation<{ id: string; body: Partial<TeamValues> }, Team>({
      mutationFn: ({ id, body }) => api.patch(`/teams/${id}`, body),
      invalidate,
      success: "Team updated",
    }),
    setMembers: useApiMutation<{ id: string; userIds: string[] }, TeamDetail>({
      mutationFn: ({ id, userIds }) => api.put(`/teams/${id}/members`, { userIds }),
      invalidate,
      success: "Members updated",
    }),
    addMembers: useApiMutation<{ id: string; userIds: string[] }, TeamDetail>({
      mutationFn: ({ id, userIds }) => api.post(`/teams/${id}/members`, { userIds }),
      invalidate,
      success: (_d, v) => (v.userIds.length === 1 ? "Member added" : `${v.userIds.length} members added`),
    }),
    removeMember: useApiMutation<{ id: string; userId: string; name: string }, TeamDetail>({
      mutationFn: ({ id, userId }) => api.delete(`/teams/${id}/members/${userId}`),
      invalidate,
      success: (_d, v) => `${v.name} removed from the team`,
    }),
    remove: useApiMutation<Team, void>({
      mutationFn: (t) => api.delete(`/teams/${t.id}`),
      invalidate,
      success: (_r, t) => `${t.name} deleted`,
    }),
  };
}
