/**
 * Activity and audit logging for mock handlers. Call these from mutations so the Activity Logs,
 * Audit Logs and dashboard reflect what the user just did:
 *
 *   logActivity(ctx, { category: "USER", action: "member.invited", description: "Invited x@y.com", target: { type: "user", id } })
 *   logAudit(ctx, { module: "Users", action: "UPDATE", entityType: "Membership", entityId: m.id, oldValue, newValue })
 */
import type { ActivityCategory } from "@/features/foundation/activity/models/types";
import type { AuditAction } from "@/features/foundation/audit/models/types";
import { uid } from "../http";
import type { OrgContext, RequestContext } from "../router";

export const MOCK_IP = "203.0.113.24";

export function browserName(ua: string | null | undefined): string | null {
  if (!ua) return null;
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "Unknown OS";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  return `${browser} on ${os}`;
}

export const currentUserAgent = () => (typeof navigator !== "undefined" ? navigator.userAgent : null);

export function logActivity(
  ctx: RequestContext | OrgContext,
  entry: {
    category: ActivityCategory;
    action: string;
    description: string;
    target?: { type: string; id: string } | null;
    metadata?: Record<string, unknown> | null;
    /** Defaults to the request's organization; null for account-level entries (sign-in, password). */
    organizationId?: string | null;
  },
) {
  const ua = currentUserAgent();
  const organizationId = entry.organizationId !== undefined ? entry.organizationId : "organizationId" in ctx ? (ctx as OrgContext).organizationId : null;
  ctx.db.activity.unshift({
    id: uid("act"),
    organizationId,
    userId: ctx.actor.user?.id ?? null,
    category: entry.category,
    action: entry.action,
    // The timeline renders "<actor> <description>", so descriptions read as a predicate ("updated …").
    description: /^[A-Z][a-z]/.test(entry.description) ? entry.description[0]!.toLowerCase() + entry.description.slice(1) : entry.description,
    actor: ctx.actor,
    target: entry.target ?? null,
    ip: MOCK_IP,
    userAgent: ua,
    browser: browserName(ua),
    scope: organizationId ? "organization" : "account",
    metadata: entry.metadata ?? null,
    createdAt: new Date().toISOString(),
  });
}

/** Values that must never reach a log: secrets themselves, not settings about them (passwordMinLength, tokenExpiresAt …). */
const SECRET_KEYS = /^(password|passwordHash|secret|token|hash|accessToken|refreshToken|clientSecret|apiKey|.*(Secret|Hash))$/i;
const redact = (v: Record<string, unknown> | null | undefined) =>
  v ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, SECRET_KEYS.test(k) ? "[redacted]" : x])) : null;

export function logAudit(
  ctx: OrgContext,
  entry: {
    module: string;
    action: AuditAction;
    entityType: string;
    entityId: string;
    oldValue?: Record<string, unknown> | null;
    newValue?: Record<string, unknown> | null;
  },
) {
  const ua = currentUserAgent();
  const oldValue = redact(entry.oldValue);
  const newValue = redact(entry.newValue);
  const changedFields =
    entry.action === "UPDATE" ? Object.keys({ ...oldValue, ...newValue }).filter((k) => JSON.stringify(oldValue?.[k]) !== JSON.stringify(newValue?.[k])) : [];
  ctx.db.audit.unshift({
    id: uid("aud"),
    organizationId: ctx.organizationId,
    module: entry.module,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    changedFields,
    actor: ctx.actor,
    ip: MOCK_IP,
    browser: browserName(ua),
    userAgent: ua,
    requestId: uid("req", 16),
    oldValue,
    newValue,
    createdAt: new Date().toISOString(),
  });
}
