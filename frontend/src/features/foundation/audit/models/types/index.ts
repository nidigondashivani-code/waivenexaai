import type { LogActor } from "@/features/foundation/activity/models/types";

export type AuditAction = "CREATE" | "UPDATE" | "DELETE";

export interface AuditEntry {
  id: string;
  module: string;
  action: AuditAction;
  entityType: string;
  entityId: string;
  changedFields: string[];
  actor: LogActor;
  ip: string | null;
  browser: string | null;
  requestId: string | null;
  createdAt: string;
}

export interface AuditDetail extends AuditEntry {
  userAgent: string | null;
  /** Changed fields only (UPDATE), the whole record (DELETE) or null (CREATE). Secrets are redacted. */
  oldValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
}

export interface AuditFacets {
  modules: string[];
  entityTypes: string[];
  actions: AuditAction[];
}
