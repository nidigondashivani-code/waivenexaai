import { AsyncLocalStorage } from 'node:async_hooks';

/**
 * Per-request context, available anywhere in the call chain without passing it around.
 * Opened by requestIdMiddleware; enriched by the authenticate middleware once the caller is known.
 * Audit, activity and logging read it so services don't have to thread actor/IP through every call.
 */
export interface RequestContextStore {
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  method?: string;
  path?: string;
  userId?: string;
  userEmail?: string;
  sessionId?: string;
  apiKeyId?: string;
  organizationId?: string;
}

const storage = new AsyncLocalStorage<RequestContextStore>();

export const RequestContext = {
  run<T>(store: RequestContextStore, fn: () => T): T {
    return storage.run(store, fn);
  },
  get(): RequestContextStore | undefined {
    return storage.getStore();
  },
  /** Merge fields into the current request's context (no-op outside a request). */
  patch(fields: Partial<RequestContextStore>): void {
    const store = storage.getStore();
    if (store) Object.assign(store, fields);
  },
};
