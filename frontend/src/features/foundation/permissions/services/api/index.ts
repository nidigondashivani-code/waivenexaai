import { useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk } from "@/shared";
import type {
  CustomPermission,
  EffectivePermissions,
  MatrixChange,
  OverrideEffect,
  PermissionCatalog,
  PermissionMatrix,
} from "@/features/foundation/permissions/models/types";
import type { CustomPermissionValues } from "@/features/foundation/permissions/models/schemas";

const MODULE = "permissions";

/** System + custom permissions, grouped by module. */
export function usePermissionCatalog() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "catalog"),
    queryFn: () => api.get<PermissionCatalog>("/permissions"),
    staleTime: 60_000,
  });
}

export function useCustomPermissions() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "custom"),
    queryFn: () => api.get<{ items: CustomPermission[] }>("/permissions/custom"),
  });
}

export function usePermissionMatrix() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "matrix"),
    queryFn: () => api.get<PermissionMatrix>("/permissions/matrix"),
  });
}

export function useEffectivePermissions(userId: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "user", userId),
    queryFn: () => api.get<EffectivePermissions>(`/permissions/users/${userId}`),
    enabled: !!userId,
  });
}

export function usePermissionMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE), qk(organizationId, "roles")];
  return {
    create: useApiMutation<CustomPermissionValues, CustomPermission>({
      mutationFn: (body) => api.post("/permissions/custom", body),
      invalidate,
      success: (p) => `${p.key} created`,
    }),
    update: useApiMutation<{ id: string; body: Omit<CustomPermissionValues, "key"> }, CustomPermission>({
      mutationFn: ({ id, body }) => api.patch(`/permissions/custom/${id}`, body),
      invalidate,
      success: "Permission updated",
    }),
    remove: useApiMutation<{ id: string; key: string }, unknown>({
      mutationFn: ({ id }) => api.delete(`/permissions/custom/${id}`),
      invalidate,
      success: (_d, p) => `${p.key} deleted`,
    }),
    saveMatrix: useApiMutation<MatrixChange[], PermissionMatrix>({
      mutationFn: (changes) => api.put("/permissions/matrix", { changes }),
      invalidate,
      success: (_d, c) => `${c.length} change${c.length === 1 ? "" : "s"} saved`,
    }),
    setOverride: useApiMutation<{ userId: string; permission: string; effect: OverrideEffect }, EffectivePermissions>({
      mutationFn: ({ userId, ...body }) => api.put(`/permissions/users/${userId}/overrides`, body),
      invalidate: [qk(organizationId, MODULE)],
      success: (_d, v) => `${v.permission} ${v.effect === "ALLOW" ? "allowed" : "denied"}`,
    }),
    removeOverride: useApiMutation<{ userId: string; permission: string }, EffectivePermissions>({
      mutationFn: ({ userId, permission }) => api.delete(`/permissions/users/${userId}/overrides`, { permission }),
      invalidate: [qk(organizationId, MODULE)],
      success: (_d, v) => `Override for ${v.permission} removed`,
    }),
  };
}
