import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import type { Department, DepartmentDetail } from "@/features/organization/departments/models/types";
import type { DepartmentValues } from "@/features/organization/departments/models/schemas";

const MODULE = "departments";

/** Data access for the Departments module (React Query over the org-scoped REST API). */
export function useDepartments(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", query),
    queryFn: ({ signal }) => api.get<Paginated<Department>>("/departments", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useDepartment(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", id),
    queryFn: () => api.get<DepartmentDetail>(`/departments/${id}`),
    enabled: !!id,
  });
}

export function useDepartmentMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    create: useApiMutation<DepartmentValues, Department>({
      mutationFn: (body) => api.post("/departments", body),
      invalidate,
      success: (d) => `${d.name} created`,
    }),
    update: useApiMutation<{ id: string; body: Partial<DepartmentValues> }, Department>({
      mutationFn: ({ id, body }) => api.patch(`/departments/${id}`, body),
      invalidate,
      success: "Department updated",
    }),
    setMembers: useApiMutation<{ id: string; userIds: string[] }, DepartmentDetail>({
      mutationFn: ({ id, userIds }) => api.put(`/departments/${id}/members`, { userIds }),
      invalidate,
      success: "Members updated",
    }),
    remove: useApiMutation<Department, void>({
      mutationFn: (d) => api.delete(`/departments/${d.id}`),
      invalidate,
      success: (_r, d) => `${d.name} deleted`,
    }),
  };
}
