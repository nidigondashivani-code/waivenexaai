import { isMockData } from "@/config/runtime";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { request } from "@/services/api/client";
import { useApiMutation, useOrg, qk, type ListQuery, type Paginated } from "@/shared";
import { uploadOptionsSchema, type UploadOptions } from "@/features/foundation/storage/models/schemas";
import type { StorageUsage, StoredFile } from "@/features/foundation/storage/models/types";

const MODULE = "storage";

export function useStorageFiles(query: ListQuery) {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "files", query),
    queryFn: ({ signal }) => api.get<Paginated<StoredFile>>("/storage/files", query, { signal }),
    placeholderData: keepPreviousData,
  });
}

export function useStorageUsage() {
  const { organizationId, api } = useOrg();
  return useQuery({
    queryKey: qk(organizationId, MODULE, "usage"),
    queryFn: () => api.get<StorageUsage>("/storage/usage"),
  });
}

export function useStorageMutations() {
  const { organizationId, api } = useOrg();
  const invalidate = [qk(organizationId, MODULE)];
  return {
    /** Errors surface inline in the uploader's file list, so no toast. */
    upload: useApiMutation<{ file: File } & UploadOptions, StoredFile>({
      mutationFn: ({ file, ...options }) => api.upload("/storage/files", file, uploadOptionsSchema.parse(options)),
      invalidate,
      success: (f) => `${f.name} uploaded`,
      onError: () => true,
    }),
    remove: useApiMutation<StoredFile, { success: boolean }>({
      mutationFn: (f) => api.delete(`/storage/files/${f.id}`),
      invalidate,
      success: (_r, f) => `${f.name} deleted`,
    }),
  };
}

/**
 * Authenticated blob fetch for inline previews (the shared client only saves downloads to disk).
 * Sends the in-memory bearer token and retries once after a session refresh on 401.
 */
export async function fetchFileBlob(organizationId: string, fileId: string, signal?: AbortSignal): Promise<Blob> {
  if (isMockData) {
    const { mockBlob } = await import("@/services/mock");
    return mockBlob(`/organizations/${organizationId}/storage/files/${encodeURIComponent(fileId)}/download?inline=true`);
  }
  const res = await request<Response>(`/organizations/${organizationId}/storage/files/${encodeURIComponent(fileId)}/download?inline=true`, {
    stream: true, signal, headers: { "x-organization-id": organizationId },
  });
  return res.blob();
}
