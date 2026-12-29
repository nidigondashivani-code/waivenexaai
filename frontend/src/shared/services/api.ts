import { download, request, type RequestOptions } from "@/services/api/client";
import type { ListQuery } from "../models/types";

/** `?a=1&b=x` from an object, skipping empty values. */
export function toQueryString(params: Record<string, unknown> | undefined): string {
  if (!params) return "";
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) v.forEach((x) => qs.append(k, String(x)));
    else qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}

/**
 * Organization-scoped API client. Every Foundation module calls the API through this:
 *   const api = orgApi(orgId);  api.get<Paginated<Team>>("/teams", { page: 1 })
 * Paths are relative to `/organizations/:organizationId`.
 */
export function orgApi(organizationId: string) {
  const base = `/organizations/${organizationId}`;
  const headers = { "x-organization-id": organizationId };
  const call = <T>(path: string, opts: RequestOptions = {}) => request<T>(`${base}${path}`, { ...opts, headers: { ...headers, ...opts.headers } });
  return {
    organizationId,
    get: <T>(path: string, query?: ListQuery | Record<string, unknown>, opts?: RequestOptions) => call<T>(`${path}${toQueryString(query)}`, opts),
    post: <T>(path: string, body?: RequestOptions["body"], signal?: AbortSignal) => call<T>(path, { method: "POST", body: body ?? {}, signal }),
    patch: <T>(path: string, body: RequestOptions["body"], signal?: AbortSignal) => call<T>(path, { method: "PATCH", body, signal }),
    put: <T>(path: string, body: RequestOptions["body"]) => call<T>(path, { method: "PUT", body }),
    delete: <T = { success: boolean }>(path: string, query?: Record<string, unknown>) => call<T>(`${path}${toQueryString(query)}`, { method: "DELETE" }),
    /** Multipart upload (`file` field plus extra fields). */
    upload: <T>(path: string, file: File, fields: Record<string, string | undefined> = {}) => {
      const form = new FormData();
      form.append("file", file);
      for (const [k, v] of Object.entries(fields)) if (v !== undefined) form.append(k, v);
      return call<T>(path, { method: "POST", body: form });
    },
    /** Authenticated download (CSV exports, files). */
    download: (path: string, fallbackName: string, query?: Record<string, unknown>) => download(`${base}${path}${toQueryString(query)}`, fallbackName),
  };
}
export type OrgApi = ReturnType<typeof orgApi>;

/**
 * Query keys: `[organizationId, module, ...rest]`. Invalidating `[orgId, "teams"]` refreshes every
 * teams query of that organization; switching organization never shows another tenant's cache.
 */
export const qk = (organizationId: string, module: string, ...rest: unknown[]) => [organizationId, module, ...rest] as const;
