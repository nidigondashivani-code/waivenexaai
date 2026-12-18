import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useApiMutation, useOrg, qk } from "@/shared";
import type { PreferenceValue, Workspace, WorkspaceDetail, WorkspaceMember, WorkspaceRole, WorkspaceSettings, WorkspaceStatus } from "@/features/organization/workspaces/models/types";
import type { WorkspaceSettingsValues, WorkspaceValues } from "@/features/organization/workspaces/models/schemas";

/** Same module key as the header switcher, so every change refreshes it too. */
const MODULE = "workspaces";

export function useWorkspaces(filters: { status?: WorkspaceStatus; search?: string }) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "list", filters),
    queryFn: ({ signal }) => api.get<{ workspaces: Workspace[] }>("/workspaces", filters, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useWorkspace(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "detail", id),
    queryFn: () => api.get<WorkspaceDetail>(`/workspaces/${id}`),
    enabled: !!id,
  });
}

export function useWorkspaceMembers(id: string | null) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "members", id),
    queryFn: () => api.get<{ members: WorkspaceMember[] }>(`/workspaces/${id}/members`),
    enabled: !!id,
  });
}

export function useWorkspaceMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    create: useApiMutation<WorkspaceValues, Workspace>({
      mutationFn: (body) => api.post("/workspaces", body),
      invalidate,
      success: (w) => `${w.name} created`,
    }),
    update: useApiMutation<{ id: string; body: Partial<Pick<WorkspaceValues, "name" | "slug" | "description">> }, Workspace>({
      mutationFn: ({ id, body }) => api.patch(`/workspaces/${id}`, body),
      invalidate,
      success: "Workspace updated",
    }),
    archive: useApiMutation<Workspace, Workspace>({
      mutationFn: (w) => api.post(`/workspaces/${w.id}/archive`),
      invalidate,
      success: (w) => `${w.name} archived`,
    }),
    restore: useApiMutation<Workspace, Workspace>({
      mutationFn: (w) => api.post(`/workspaces/${w.id}/restore`),
      invalidate,
      success: (w) => `${w.name} restored`,
    }),
    remove: useApiMutation<Workspace, void>({
      mutationFn: (w) => api.delete(`/workspaces/${w.id}`),
      invalidate,
      success: (_r, w) => `${w.name} deleted`,
    }),
    addMembers: useApiMutation<{ id: string; userIds: string[]; role: WorkspaceRole }, { added: number }>({
      mutationFn: ({ id, ...body }) => api.post(`/workspaces/${id}/members`, body),
      invalidate,
      success: (r) => (r.added === 1 ? "1 member added" : `${r.added} members added`),
    }),
    updateMember: useApiMutation<{ id: string; userId: string; role: WorkspaceRole }, WorkspaceMember>({
      mutationFn: ({ id, userId, role }) => api.patch(`/workspaces/${id}/members/${userId}`, { role }),
      invalidate,
      success: (m) => `${m.user.name} is now a workspace ${m.role.toLowerCase()}`,
    }),
    removeMember: useApiMutation<{ id: string; member: WorkspaceMember }, void>({
      mutationFn: ({ id, member }) => api.delete(`/workspaces/${id}/members/${member.user.id}`),
      invalidate,
      success: (_r, { member }) => `${member.user.name} removed from the workspace`,
    }),
    updateSettings: useApiMutation<{ id: string; body: Partial<WorkspaceSettingsValues> & { preferences?: Record<string, PreferenceValue | null> } }, WorkspaceSettings>({
      mutationFn: ({ id, body }) => api.patch(`/workspaces/${id}/settings`, body),
      invalidate,
      success: "Preferences saved",
    }),
  };
}
