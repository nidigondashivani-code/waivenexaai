import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { CustomRole, RoleMember, RoleRef, RolesResponse } from "@/features/foundation/roles/models/types";
import type { RoleValues } from "@/features/foundation/roles/models/schemas";

const MODULE = "roles";

/** System + custom roles of the organization. */
export function useRoles() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list"),
    queryFn: () => api.get<RolesResponse>("/roles"),
  });
}

export function useRoleMembers(ref: RoleRef | null, query: ListQuery) {
  const { organizationId, api } = useOrg();
  const path = !ref ? "" : ref.kind === "system" ? `/roles/system/${ref.role.key}/members` : `/roles/${ref.role.id}/members`;
  return useQuery({
    queryKey: qk(organizationId, MODULE, "members", path, query),
    queryFn: ({ signal }) => api.get<Paginated<RoleMember>>(path, query, { signal }),
    enabled: !!ref,
    placeholderData: keepPreviousData,
  });
}

export function useRoleMutations() {
  const { organizationId, api } = useOrg();
  // Role changes move the matrix and every member's effective permissions.
  const invalidate = [qk(organizationId, MODULE), qk(organizationId, "permissions")];
  return {
    create: useApiMutation<RoleValues, CustomRole>({
      mutationFn: (body) => api.post("/roles", body),
      invalidate,
      success: (r) => `${r.name} created`,
    }),
    update: useApiMutation<{ id: string; body: Partial<RoleValues> }, CustomRole>({
      mutationFn: ({ id, body }) => api.patch(`/roles/${id}`, body),
      invalidate,
      success: "Role updated",
    }),
    duplicate: useApiMutation<CustomRole, CustomRole>({
      mutationFn: (r) => api.post(`/roles/${r.id}/duplicate`, {}),
      invalidate,
      success: (r) => `${r.name} created`,
    }),
    remove: useApiMutation<CustomRole, void>({
      mutationFn: (r) => api.delete(`/roles/${r.id}`),
      invalidate,
      success: (_d, r) => `${r.name} deleted`,
    }),
    assign: useApiMutation<{ id: string; userIds: string[] }, { assigned: number; skipped: number }>({
      mutationFn: ({ id, userIds }) => api.post(`/roles/${id}/members`, { userIds }),
      invalidate,
      success: (d) => (d.assigned === 1 ? "Role assigned to 1 person" : `Role assigned to ${d.assigned} people`),
    }),
    unassign: useApiMutation<{ id: string; userId: string; name: string }, unknown>({
      mutationFn: ({ id, userId }) => api.delete(`/roles/${id}/members/${userId}`),
      invalidate,
      success: (_d, v) => `Role removed from ${v.name}`,
    }),
  };
}
