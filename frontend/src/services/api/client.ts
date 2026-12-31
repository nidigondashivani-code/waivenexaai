import type { ApiErrorBody, AuthResponse } from "./types";
import { API_URL, isMockData } from "@/config/runtime";

export { API_URL };

function requestMessage(status: number) {
  switch (status) {
    case 0: return "Can't reach the server. Check your connection and try again.";
    case 401: return "Sign in to continue.";
    case 403: return "Your role does not allow this action.";
    case 429: return "Too many requests. Wait a moment before trying again.";
    default: return "The server couldn't complete this request.";
  }
}

/** Normalised API error. `messages` is always an array; `message` is the first one. */
export class ApiError extends Error {
  safeRead = false;
  readonly status: number;
  readonly code?: string;
  readonly messages: string[];
  readonly requestId: string | null;
  readonly details?: Record<string, unknown>;

  constructor(status: number, body: Partial<ApiErrorBody> | null) {
    const messages = (Array.isArray(body?.message) ? body.message : [body?.message]).filter((value): value is string => typeof value === "string" && !!value.trim());
    super(messages[0] ?? requestMessage(status));
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code;
    this.messages = messages.length ? messages : [this.message];
    this.requestId = typeof body?.requestId === "string" && /^[\w-]{1,100}$/.test(body.requestId) ? body.requestId : null;
    this.details = body?.details;
  }
}

/* ── 402 Payment Required: the subscription is not usable, or AI credits ran out. ─ */

const paymentRequiredListeners = new Set<(error: ApiError) => void>();

/**
 * Called for every 402 the API answers (`SUBSCRIPTION_REQUIRED`, `INSUFFICIENT_CREDITS`), whichever
 * screen or hook made the request. The dashboard shell listens to explain it and open the upgrade page.
 */
export function onPaymentRequired(fn: (error: ApiError) => void) {
  paymentRequiredListeners.add(fn);
  return () => {
    paymentRequiredListeners.delete(fn);
  };
}

function surface(error: ApiError): ApiError {
  if (error.status === 402) paymentRequiredListeners.forEach((fn) => fn(error));
  return error;
}

/* ── Access token: kept in memory only (never localStorage). ─────────────── */

let sessionVersion = 0;
let accessToken: string | null = null;
let refreshInFlight: Promise<AuthResponse | null> | null = null;
const listeners = new Set<(auth: AuthResponse | null) => void>();

export const tokenStore = {
  version: () => sessionVersion,
  get: () => accessToken,
  set(token: string | null) {
    sessionVersion++;
    refreshInFlight = null;
    accessToken = token;
  },
  /** Notified whenever a refresh succeeds or fails, so React state stays in sync. */
  subscribe(fn: (auth: AuthResponse | null) => void) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

/**
 * Exchange the httpOnly refresh cookie for a new access token.
 * Concurrent callers share one request (the server rotates the token, so parallel refreshes would trip reuse detection).
 */
export function refreshSession(): Promise<AuthResponse | null> {
  const version = sessionVersion;
  refreshInFlight ??= (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include", signal: AbortSignal.timeout(15000) });
      if (!res.ok) throw new ApiError(res.status, { message: "We couldn't verify your session.", requestId: res.headers.get("x-request-id") ?? undefined });
      const auth = (await res.json()) as AuthResponse;
      if (version !== sessionVersion) return null;
      if (!auth?.accessToken) throw new ApiError(502, null);
      accessToken = auth.accessToken;
      listeners.forEach((fn) => fn(auth));
      return auth;
    } catch (error) {
      if (version !== sessionVersion) return null;
      if (!(error instanceof ApiError)) throw new ApiError(0, null);
      if (error.status !== 401 && error.status !== 403) throw error;
      sessionVersion++;
      refreshInFlight = null;
      accessToken = null;
      listeners.forEach((fn) => fn(null));
      return null;
    } finally {
      if (version === sessionVersion) refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

type Body = Record<string, unknown> | unknown[] | FormData | undefined;

export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: Body;
  /** Renew on 401. Only reads may be replayed after renewal. */
  auth?: boolean;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  /** Return an authenticated response stream after normal session refresh and error handling. */
  stream?: boolean;
}

// A delayed 401 may belong to an older token that another request already refreshed.
async function retryWithCurrentSession(sentToken: string | null, version: number) {
  if (version !== sessionVersion) return false;
  if (sentToken !== accessToken) return !!accessToken;
  return !!(await refreshSession());
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  try {
    return await performRequest<T>(path, options);
  } catch (error) {
    if (error instanceof ApiError && !options.signal?.aborted && (options.method ?? "GET") === "GET" && !options.stream) error.safeRead = true;
    throw error;
  }
}

async function performRequest<T>(path: string, { method = "GET", body, auth = true, headers = {}, signal, stream }: RequestOptions = {}): Promise<T> {
  // Mock data source: answered in the browser from seeded JSON (src/services/mock). Loaded on demand so the
  // mock never ships in builds that talk to a real API.
  if (isMockData) {
    const { mockRequest } = await import("@/services/mock");
    return mockRequest<T>(method, path, body).catch((err: unknown) => {
      throw err instanceof ApiError ? surface(err) : err;
    });
  }
  const timeout = method === "GET" && !stream ? AbortSignal.timeout(30000) : undefined;
  if (timeout) signal = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  const send = () =>
    fetch(`${API_URL}${path}`, {
      method,
      credentials: "include",
      signal,
      headers: {
        Accept: "application/json",
        // FormData sets its own multipart boundary.
        ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...headers,
      },
      body: body ? (isForm ? (body as FormData) : JSON.stringify(body)) : undefined,
    });

  const version = sessionVersion;
  const sentToken = accessToken;
  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && auth && path !== "/auth/refresh") {
      if (!signal?.aborted && await retryWithCurrentSession(sentToken, version) && version === sessionVersion) {
        signal?.throwIfAborted();
        if (method !== "GET") throw new ApiError(401, {
          code: "SESSION_RENEWED", message: "Your session was renewed. Check your changes and submit again.",
          requestId: res.headers.get("x-request-id"),
        });
        res = await send();
      }
    }
  } catch (err) {
    if (timeout?.aborted) throw new ApiError(408, { message: "The server took too long to respond." });
    if ((err as Error).name === "AbortError") throw err;
    throw err instanceof ApiError ? err : new ApiError(0, null);
  }

  if (auth && version !== sessionVersion && res.ok) throw new DOMException("Session changed", "AbortError");
  if (stream && res.ok) return res as T;
  if (res.status === 204) return undefined as T;
  const requestId = res.headers.get("x-request-id") ?? undefined;
  const data = await res.json().catch(() => {
    if (timeout?.aborted) throw new ApiError(408, { message: "The server took too long to respond.", requestId });
    if (signal?.aborted) throw signal.reason;
    if (res.ok) throw new ApiError(502, { message: "The server returned an incomplete response.", requestId });
    return null;
  });
  if (auth && version !== sessionVersion && res.ok) throw new DOMException("Session changed", "AbortError");
  if (!res.ok) throw surface(new ApiError(res.status, { ...data, requestId: data?.requestId ?? requestId }));
  return data as T;
}

/**
 * Authenticated file download (CSV exports, stored files). Fetches with the bearer token, then saves
 * the blob under the server's Content-Disposition filename (or `fallbackName`).
 */
export async function download(path: string, fallbackName: string): Promise<void> {
  if (isMockData) {
    const { mockDownload } = await import("@/services/mock");
    return mockDownload(path, fallbackName);
  }
  const get = () =>
    fetch(`${API_URL}${path}`, {
      credentials: "include",
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
  const version = sessionVersion;
  const sentToken = accessToken;
  let res = await get();
  if (res.status === 401 && (await retryWithCurrentSession(sentToken, version)) && version === sessionVersion) res = await get();
  if (version !== sessionVersion && res.ok) throw new DOMException("Session changed", "AbortError");
  if (!res.ok) throw surface(new ApiError(res.status, await res.json().catch(() => null)));
  const disposition = res.headers.get("content-disposition") ?? "";
  const name = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition)?.[1];
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement("a"), { href: url, download: name ? decodeURIComponent(name) : fallbackName });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Full-page URL that starts an OAuth flow on the API. */
export const oauthUrl = (provider: string) => `${API_URL}/auth/oauth/${provider}`;
