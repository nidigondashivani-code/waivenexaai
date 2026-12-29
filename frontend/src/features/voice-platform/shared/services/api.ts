import * as React from "react";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { qk } from "@/shared/services/api";

/**
 * The Voice Platform API client: the org-scoped API with every path under `/voice`
 * (`/organizations/:orgId/voice/...`). Query keys are `[orgId, "voice", area, ...]`, so
 * invalidating `voiceKey("agents")` refreshes every agents query.
 */
export function useVoiceApi() {
  const { organizationId, api, permissions } = useOrg();
  return React.useMemo(() => {
    const p = (path: string) => `/voice${path.startsWith("/") ? path : `/${path}`}`;
    // Typed DTO interfaces have no index signature; the client serializes any object or FormData.
    type Body = Parameters<typeof api.post>[1];
    const b = (body: object | FormData | undefined) => body as Body;
    return {
      organizationId,
      permissions,
      api: {
        get: <T>(path: string, query?: Record<string, unknown>, signal?: AbortSignal) => api.get<T>(p(path), query, { signal }),
        post: <T>(path: string, body?: object | FormData, signal?: AbortSignal) => api.post<T>(p(path), b(body), signal),
        patch: <T>(path: string, body: object, signal?: AbortSignal) => api.patch<T>(p(path), b(body), signal),
        put: <T>(path: string, body: object) => api.put<T>(p(path), b(body)),
        delete: <T = { success: boolean }>(path: string, query?: Record<string, unknown>) => api.delete<T>(p(path), query),
        upload: <T>(path: string, file: File, fields?: Record<string, string | undefined>) => api.upload<T>(p(path), file, fields),
        /** Multipart with several files under `files` plus text fields. */
        uploadMany: <T>(path: string, files: File[], fields: Record<string, string | undefined> = {}) => {
          const form = new FormData();
          for (const f of files) form.append("files", f, f.name);
          for (const [k, v] of Object.entries(fields)) if (v !== undefined) form.append(k, v);
          return api.post<T>(p(path), form);
        },
        download: (path: string, fallbackName: string, query?: Record<string, unknown>) => api.download(p(path), fallbackName, query),
      },
      /** Query key under the voice namespace. */
      key: (...rest: unknown[]) => qk(organizationId, "voice", ...rest),
    };
  }, [organizationId, api, permissions]);
}

export type VoiceApi = ReturnType<typeof useVoiceApi>["api"];
