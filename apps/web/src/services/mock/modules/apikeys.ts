/**
 * Mock API keys (`/organizations/:orgId/api-keys/*`) and the shared key machinery used by personal
 * access tokens (developer module): one `apiKeys` table with kind ORGANIZATION | PERSONAL, daily
 * usage (`apiKeyUsage`) and request logs (`apiRequests`). Keys are shown once on create /
 * regenerate; only the 12-character prefix is stored afterwards. Mirrors
 * services/authentication-service/src/foundation/apikeys.
 */
import type { ApiKey, ApiKeyKind, ApiKeyStatus, ApiKeyUsage, ApiKeyWithSecret, ScopeGroup, ScopeOption } from "@/modules/developer/apikeys/types";
import { badRequest, conflict, daysAgo, daysFromNow, MockHttpError, minutesAgo, notFound, nowIso, paginate, prng, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit, MOCK_IP } from "../core/logs";
import { PERMISSION_CATALOG } from "../core/rbac";
import { DEMO_ORG_ID } from "../core/seed";
import { table, type MockDb } from "../core/tables";
import { userSummary } from "../core/views";
import data from "../data/apikeys.json";
import devData from "../data/developer.json";
import { dispatchWebhookEvent } from "./webhooks";

/* ── tables ─────────────────────────────────────────────────────────────── */

/** Table `apiKeys`: organization keys and personal access tokens. Never holds the secret. */
export interface ApiKeyRow {
  id: string;
  organizationId: string;
  kind: ApiKeyKind;
  /** Owner of a personal access token (null for organization keys) */
  userId: string | null;
  name: string;
  description: string | null;
  /** First 12 characters of the key */
  prefix: string;
  scopes: string[];
  expiresAt: string | null;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  usageCount: number;
  revokedAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Table `apiKeyUsage`: requests per key per UTC day. */
export interface ApiKeyUsageRow {
  apiKeyId: string;
  organizationId: string;
  /** YYYY-MM-DD */
  date: string;
  count: number;
  errors: number;
}

/** Table `apiRequests`: requests made with keys / tokens (developer logs, key usage "recent"). */
export interface ApiRequestLogRow {
  id: string;
  organizationId: string;
  apiKeyId: string | null;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}

export const keys = (db: MockDb) => table<ApiKeyRow>(db, "apiKeys");
export const usageRows = (db: MockDb) => table<ApiKeyUsageRow>(db, "apiKeyUsage");
export const requestLogs = (db: MockDb) => table<ApiRequestLogRow>(db, "apiRequests");

/* ── helpers ────────────────────────────────────────────────────────────── */

const URL_SAFE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
/** Random url-safe token (like generateOpaqueToken: 32 bytes → 43 chars). */
export function randomToken(length = 43): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (b) => URL_SAFE[b % 64]).join("");
}

export function generateApiKey() {
  const key = `wnk_${randomToken(43)}`;
  return { key, prefix: key.slice(0, 12) };
}

export function keyStatus(k: Pick<ApiKeyRow, "revokedAt" | "expiresAt">, now = Date.now()): ApiKeyStatus {
  if (k.revokedAt) return "REVOKED";
  if (k.expiresAt && Date.parse(k.expiresAt) <= now) return "EXPIRED";
  return "ACTIVE";
}

/** Active and unused for `days` (or never used and older than that): the security score flags these. */
export function isStaleKey(k: ApiKeyRow, days: number) {
  if (keyStatus(k) !== "ACTIVE") return false;
  const before = Date.now() - days * 86_400_000;
  return k.lastUsedAt ? Date.parse(k.lastUsedAt) < before : Date.parse(k.createdAt) < before;
}

export function apiKeyView(db: MockDb, k: ApiKeyRow): ApiKey {
  return {
    id: k.id,
    kind: k.kind,
    name: k.name,
    description: k.description,
    prefix: k.prefix,
    scopes: [...k.scopes],
    status: keyStatus(k),
    expiresAt: k.expiresAt,
    lastUsedAt: k.lastUsedAt,
    lastUsedIp: k.lastUsedIp,
    usageCount: k.usageCount,
    revokedAt: k.revokedAt,
    createdBy: userSummary(db, k.createdById),
    createdAt: k.createdAt,
    updatedAt: k.updatedAt,
  };
}

const auditShape = (k: ApiKeyRow): Record<string, unknown> => ({
  id: k.id,
  kind: k.kind,
  name: k.name,
  description: k.description,
  prefix: k.prefix,
  scopes: [...k.scopes],
  expiresAt: k.expiresAt,
  revokedAt: k.revokedAt,
  userId: k.userId,
});

/* ── scopes ─────────────────────────────────────────────────────────────── */

function scopeOptions(): ScopeOption[] {
  return PERMISSION_CATALOG.map((p) => ({ key: p.key, name: p.name, description: p.description, module: p.module, custom: false }));
}

/** Scopes the caller may put on a key: permissions that exist and that the caller holds. */
export function grantableScopes(ctx: OrgContext): ScopeGroup[] {
  const groups = new Map<string, ScopeOption[]>();
  for (const o of scopeOptions().filter((o) => ctx.permissions.has(o.key))) groups.set(o.module, [...(groups.get(o.module) ?? []), o]);
  return [...groups.entries()].map(([module, scopes]) => ({ module, scopes }));
}

export function assertGrantable(ctx: OrgContext, scopes: string[]) {
  if (scopes.length === 0) return;
  const known = new Set(scopeOptions().map((o) => o.key));
  const unknown = scopes.filter((s) => !known.has(s));
  if (unknown.length) throw badRequest(`Unknown scope: ${unknown.join(", ")}`, "SCOPE_UNKNOWN", { field: "scopes", scopes: unknown });
  const missing = scopes.filter((s) => !ctx.permissions.has(s));
  if (missing.length) throw new MockHttpError(403, "SCOPE_NOT_GRANTABLE", `You can't grant permissions you don't have: ${missing.join(", ")}`, { field: "scopes", scopes: missing });
}

export function parseExpiry(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const t = Date.parse(String(value));
  if (Number.isNaN(t) || t <= Date.now()) throw badRequest("The expiry date must be in the future", "EXPIRY_IN_PAST", { field: "expiresAt" });
  return new Date(t).toISOString();
}

function validName(value: unknown): string {
  const name = typeof value === "string" ? value.trim() : "";
  if (name.length < 2 || name.length > 80) throw badRequest("Name must be 2–80 characters", "VALIDATION_FAILED", { field: "name" });
  return name;
}

function validDescription(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const d = String(value).trim();
  if (d.length > 500) throw badRequest("Description must be 500 characters or fewer", "VALIDATION_FAILED", { field: "description" });
  return d || null;
}

function validScopes(value: unknown, requireOne: boolean): string[] {
  if (!Array.isArray(value) || value.some((s) => typeof s !== "string")) throw badRequest("scopes must be a list of permission keys", "VALIDATION_FAILED", { field: "scopes" });
  const scopes = [...new Set(value as string[])];
  if (requireOne && scopes.length === 0) throw badRequest("Pick at least one scope", "VALIDATION_FAILED", { field: "scopes" });
  if (scopes.length > 200) throw badRequest("Use at most 200 scopes", "VALIDATION_FAILED", { field: "scopes" });
  return scopes;
}

/* ── shared CRUD (organization keys and personal tokens) ────────────────── */

export interface KeyScope {
  kind: ApiKeyKind;
  /** Owner of personal tokens */
  userId?: string;
}

const isPersonal = (s: KeyScope) => s.kind === "PERSONAL";
const entityType = (s: KeyScope) => (isPersonal(s) ? "PersonalAccessToken" : "ApiKey");
const auditModule = (s: KeyScope) => (isPersonal(s) ? "Developer" : "API keys");

export function requireKey(ctx: OrgContext, scope: KeyScope, id: string): ApiKeyRow {
  const k = keys(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId && x.kind === scope.kind);
  if (!k || (isPersonal(scope) && k.userId !== scope.userId))
    throw isPersonal(scope) ? notFound("Access token", "TOKEN_NOT_FOUND") : notFound("API key", "API_KEY_NOT_FOUND");
  return k;
}

const API_KEY_SORTERS: Record<string, (k: ApiKeyRow) => string | number | null> = {
  createdAt: (k) => k.createdAt,
  name: (k) => k.name.toLowerCase(),
  lastUsedAt: (k) => k.lastUsedAt,
  usageCount: (k) => k.usageCount,
  expiresAt: (k) => k.expiresAt,
  updatedAt: (k) => k.updatedAt,
};

export function listKeys(ctx: OrgContext, scope: KeyScope) {
  const status = qs.str(ctx.query, "status")?.toUpperCase();
  const search = qs.str(ctx.query, "search")?.toLowerCase();
  const rows = keys(ctx.db).filter(
    (k) =>
      k.organizationId === ctx.organizationId &&
      k.kind === scope.kind &&
      (!isPersonal(scope) || k.userId === scope.userId) &&
      (!status || keyStatus(k) === status) &&
      (!search || k.name.toLowerCase().includes(search) || (k.description ?? "").toLowerCase().includes(search) || k.prefix.toLowerCase().startsWith(search)),
  );
  const page = paginate(rows, ctx.query, { sorters: API_KEY_SORTERS, defaultSort: "createdAt", defaultOrder: "desc" });
  return { ...page, items: page.items.map((k) => apiKeyView(ctx.db, k)) };
}

function publish(ctx: OrgContext, scope: KeyScope, k: ApiKeyRow, action: "created" | "updated" | "regenerated" | "revoked" | "deleted") {
  const personal = isPersonal(scope);
  const verbs = { created: personal ? "Created" : "Generated", updated: "Updated", regenerated: "Regenerated", revoked: personal ? "Revoked" : "Deactivated", deleted: personal ? "Revoked" : "Deleted" };
  const type = personal ? `personal_token.${action === "deleted" ? "revoked" : action}` : `apikey.${action}`;
  logActivity(ctx, {
    category: "API",
    action: type,
    description: `${verbs[action]} ${personal ? "personal access token" : "API key"} "${k.name}"`,
    target: { type: personal ? "personal_token" : "api_key", id: k.id },
    metadata: { name: k.name, prefix: k.prefix },
  });
  if (!personal) dispatchWebhookEvent(ctx, type, { id: k.id, name: k.name, prefix: k.prefix });
}

export function createKey(ctx: OrgContext, scope: KeyScope): ApiKeyWithSecret {
  const b = ctx.body as Record<string, unknown>;
  const name = validName(b.name);
  const description = validDescription(b.description) ?? null;
  const scopes = validScopes(b.scopes ?? [], isPersonal(scope));
  assertGrantable(ctx, scopes);
  const expiresAt = parseExpiry(b.expiresAt) ?? null;
  const { key, prefix } = generateApiKey();
  const now = nowIso();
  const row: ApiKeyRow = {
    id: uid(isPersonal(scope) ? "pat" : "key"),
    organizationId: ctx.organizationId,
    kind: scope.kind,
    userId: isPersonal(scope) ? (scope.userId ?? null) : null,
    name,
    description,
    prefix,
    scopes,
    expiresAt,
    lastUsedAt: null,
    lastUsedIp: null,
    usageCount: 0,
    revokedAt: null,
    createdById: ctx.user.id,
    createdAt: now,
    updatedAt: now,
  };
  keys(ctx.db).unshift(row);
  logAudit(ctx, { module: auditModule(scope), action: "CREATE", entityType: entityType(scope), entityId: row.id, newValue: auditShape(row) });
  publish(ctx, scope, row, "created");
  return { apiKey: apiKeyView(ctx.db, row), key };
}

function revokedError() {
  return conflict("This key has been deactivated and can no longer be changed", "API_KEY_REVOKED");
}

export function updateKey(ctx: OrgContext, scope: KeyScope, id: string): ApiKey {
  const k = requireKey(ctx, scope, id);
  if (k.revokedAt) throw revokedError();
  const b = ctx.body as Record<string, unknown>;
  const before = auditShape(k);
  const name = b.name !== undefined ? validName(b.name) : undefined;
  const description = validDescription(b.description);
  const scopes = b.scopes !== undefined ? validScopes(b.scopes, isPersonal(scope)) : undefined;
  if (scopes) assertGrantable(ctx, scopes.filter((s) => !k.scopes.includes(s)));
  const expiresAt = parseExpiry(b.expiresAt);
  if (name !== undefined) k.name = name;
  if (description !== undefined) k.description = description;
  if (scopes !== undefined) k.scopes = scopes;
  if (expiresAt !== undefined) k.expiresAt = expiresAt;
  k.updatedAt = nowIso();
  logAudit(ctx, { module: auditModule(scope), action: "UPDATE", entityType: entityType(scope), entityId: k.id, oldValue: before, newValue: auditShape(k) });
  publish(ctx, scope, k, "updated");
  return apiKeyView(ctx.db, k);
}

export function regenerateKey(ctx: OrgContext, scope: KeyScope, id: string): ApiKeyWithSecret {
  const k = requireKey(ctx, scope, id);
  if (k.revokedAt) throw revokedError();
  assertGrantable(ctx, k.scopes);
  const before = auditShape(k);
  const { key, prefix } = generateApiKey();
  Object.assign(k, { prefix, lastUsedAt: null, lastUsedIp: null, updatedAt: nowIso() });
  logAudit(ctx, { module: auditModule(scope), action: "UPDATE", entityType: entityType(scope), entityId: k.id, oldValue: before, newValue: auditShape(k) });
  publish(ctx, scope, k, "regenerated");
  return { apiKey: apiKeyView(ctx.db, k), key };
}

export function revokeKey(ctx: OrgContext, scope: KeyScope, id: string): ApiKey {
  const k = requireKey(ctx, scope, id);
  if (k.revokedAt) return apiKeyView(ctx.db, k);
  const before = auditShape(k);
  k.revokedAt = nowIso();
  k.updatedAt = k.revokedAt;
  logAudit(ctx, { module: auditModule(scope), action: "UPDATE", entityType: entityType(scope), entityId: k.id, oldValue: before, newValue: auditShape(k) });
  publish(ctx, scope, k, "revoked");
  return apiKeyView(ctx.db, k);
}

export function deleteKey(ctx: OrgContext, scope: KeyScope, id: string) {
  const k = requireKey(ctx, scope, id);
  const rows = keys(ctx.db);
  rows.splice(rows.indexOf(k), 1);
  logAudit(ctx, { module: auditModule(scope), action: "DELETE", entityType: entityType(scope), entityId: k.id, oldValue: auditShape(k) });
  publish(ctx, scope, k, "deleted");
  return { success: true };
}

/* ── usage ──────────────────────────────────────────────────────────────── */

const USAGE_DAYS = 30;
const DAY = 86_400_000;

export const requestView = (r: ApiRequestLogRow) => ({
  id: r.id,
  method: r.method,
  path: r.path,
  statusCode: r.statusCode,
  durationMs: r.durationMs,
  ip: r.ip,
  userAgent: r.userAgent,
  requestId: r.requestId,
  createdAt: r.createdAt,
});

function usage(ctx: OrgContext, id: string): ApiKeyUsage {
  const k = requireKey(ctx, { kind: "ORGANIZATION" }, id);
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const since = today - (USAGE_DAYS - 1) * DAY;
  const byDay = new Map(usageRows(ctx.db).filter((u) => u.apiKeyId === k.id).map((u) => [u.date, u]));
  const daily = Array.from({ length: USAGE_DAYS }, (_, i) => {
    const date = new Date(since + i * DAY).toISOString().slice(0, 10);
    const u = byDay.get(date);
    return { date, count: u?.count ?? 0, errors: u?.errors ?? 0 };
  });
  const requests = daily.reduce((t, d) => t + d.count, 0);
  const errors = daily.reduce((t, d) => t + d.errors, 0);
  const recent = requestLogs(ctx.db)
    .filter((r) => r.apiKeyId === k.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 20)
    .map(requestView);
  return { apiKeyId: k.id, totals: { requests, errors, errorRate: requests ? errors / requests : 0, allTime: k.usageCount, lastUsedAt: k.lastUsedAt }, daily, recent };
}

/* ── routes ─────────────────────────────────────────────────────────────── */

function routes(r: Router) {
  const ORG: KeyScope = { kind: "ORGANIZATION" };
  r.org.get("/api-keys", (ctx) => listKeys(ctx, ORG), { permission: "apikey:read" });
  r.org.get("/api-keys/scopes", (ctx) => grantableScopes(ctx), { permission: "apikey:read" });
  r.org.post("/api-keys", (ctx) => createKey(ctx, ORG), { permission: "apikey:create" });
  r.org.get("/api-keys/:id", (ctx) => apiKeyView(ctx.db, requireKey(ctx, ORG, ctx.params.id!)), { permission: "apikey:read" });
  r.org.get("/api-keys/:id/usage", (ctx) => usage(ctx, ctx.params.id!), { permission: "apikey:read" });
  r.org.patch("/api-keys/:id", (ctx) => updateKey(ctx, ORG, ctx.params.id!), { permission: "apikey:update" });
  r.org.post("/api-keys/:id/regenerate", (ctx) => regenerateKey(ctx, ORG, ctx.params.id!), { permission: "apikey:create" });
  r.org.post("/api-keys/:id/revoke", (ctx) => revokeKey(ctx, ORG, ctx.params.id!), { permission: "apikey:delete" });
  r.org.delete("/api-keys/:id", (ctx) => deleteKey(ctx, ORG, ctx.params.id!), { permission: "apikey:delete" });
}

/* ── seed ───────────────────────────────────────────────────────────────── */

interface SeedKey {
  id: string;
  name: string;
  description: string | null;
  scopes: string[];
  createdDaysAgo: number;
  expiresInDays: number | null;
  lastUsedMinutesAgo: number;
  lastUsedIp: string;
  requestsPerDay: number;
  errorRate: number;
  revokedDaysAgo: number | null;
}

const fakePrefix = (rand: ReturnType<typeof prng>) => "wnk_" + Array.from({ length: 8 }, () => URL_SAFE[rand.int(0, 61)]).join("");

const ERROR_STATUSES = [400, 401, 403, 404, 404, 409, 422, 429, 429, 500, 503];
const ORG_SAMPLE_IDS = {
  userId: ["usr_vikram", "usr_meera", "usr_arjun", "usr_kavya", "usr_liam", "usr_divya", "usr_zara", "usr_emma"],
  teamId: ["team_platform", "team_ai", "team_support", "team_growth"],
  webhookId: ["whk_crm", "whk_billing"],
};

/** Deterministic usage history and request log for one seeded key / token. */
function seedHistory(db: MockDb, row: ApiKeyRow, seedKey: SeedKey, seedNo: number) {
  const rand = prng(1000 + seedNo);
  const lastUsed = Date.parse(row.lastUsedAt ?? row.createdAt);
  const created = Date.parse(row.createdAt);
  const now = new Date();
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  let total = 0;
  for (let i = 0; i < USAGE_DAYS; i++) {
    const dayStart = today - i * DAY;
    if (dayStart > lastUsed || dayStart + DAY < created || seedKey.requestsPerDay === 0) continue;
    const weekend = [0, 6].includes(new Date(dayStart).getUTCDay());
    const count = Math.max(1, Math.round(seedKey.requestsPerDay * (0.65 + rand.next() * 0.7) * (weekend ? 0.45 : 1)));
    const errors = Math.round(count * seedKey.errorRate * (0.4 + rand.next() * 1.2));
    usageRows(db).push({ apiKeyId: row.id, organizationId: row.organizationId, date: new Date(dayStart).toISOString().slice(0, 10), count, errors });
    total += count;
  }
  const olderDays = Math.max(0, (Math.min(lastUsed, today - USAGE_DAYS * DAY) - created) / DAY);
  row.usageCount = total + Math.round(olderDays * Math.max(seedKey.requestsPerDay, 20) * 0.8);

  // Recent requests, newest first, walking back from lastUsedAt.
  const n = seedKey.requestsPerDay === 0 ? 3 : Math.min(140, Math.max(12, Math.round(seedKey.requestsPerDay / 8)));
  const weights = devData.endpoints.flatMap((e) => Array<typeof e>(e.weight).fill(e));
  const scaleMinutes = seedKey.requestsPerDay > 0 ? Math.max(1, Math.round(1440 / seedKey.requestsPerDay) * 6) : 600;
  let t = lastUsed;
  for (let i = 0; i < n; i++) {
    const ep = rand.pick(weights);
    const path = `/api/v1/organizations/${row.organizationId}` + ep.path.replace(/\{(\w+)\}/g, (_m, p: keyof typeof ORG_SAMPLE_IDS) => rand.pick(ORG_SAMPLE_IDS[p] ?? ["x"]));
    const failed = rand.chance(Math.max(seedKey.errorRate * 2.5, 0.01));
    const ok = ep.method === "POST" ? 201 : ep.method === "DELETE" ? 204 : ep.method === "GET" && rand.chance(0.05) ? 304 : 200;
    const statusCode = failed ? rand.pick(ERROR_STATUSES) : ok;
    requestLogs(db).push({
      id: `req_${row.id}_${i}`,
      organizationId: row.organizationId,
      apiKeyId: row.id,
      method: ep.method,
      path,
      statusCode,
      durationMs: statusCode >= 500 ? rand.int(800, 4800) : rand.int(18, ep.method === "GET" ? 240 : 420),
      ip: i % 9 === 0 ? MOCK_IP : row.lastUsedIp,
      userAgent: devData.clients[(seedNo + (i % 3 === 0 ? 1 : 0)) % devData.clients.length]!,
      requestId: `req_${Math.floor(rand.next() * 1e16).toString(36).padStart(10, "0")}`,
      createdAt: new Date(t).toISOString(),
    });
    t -= rand.int(1, scaleMinutes) * 60_000 + rand.int(0, 59_000);
  }
}

export function seedKey(db: MockDb, s: SeedKey, kind: ApiKeyKind, createdById: string, userId: string | null, seedNo: number) {
  const rand = prng(500 + seedNo);
  const row: ApiKeyRow = {
    id: s.id,
    organizationId: DEMO_ORG_ID,
    kind,
    userId,
    name: s.name,
    description: s.description,
    prefix: fakePrefix(rand),
    scopes: s.scopes,
    expiresAt: s.expiresInDays === null ? null : daysFromNow(s.expiresInDays),
    lastUsedAt: minutesAgo(s.lastUsedMinutesAgo),
    lastUsedIp: s.lastUsedIp,
    usageCount: 0,
    revokedAt: s.revokedDaysAgo === null ? null : daysAgo(s.revokedDaysAgo),
    createdById,
    createdAt: daysAgo(s.createdDaysAgo, 3),
    updatedAt: daysAgo(Math.min(s.createdDaysAgo, s.revokedDaysAgo ?? 7)),
  };
  keys(db).push(row);
  seedHistory(db, row, s, seedNo);
}

function seed(db: MockDb) {
  data.keys.forEach((k, i) => seedKey(db, k, "ORGANIZATION", k.createdBy, null, i));
  devData.personalTokens.forEach((t, i) => seedKey(db, t, "PERSONAL", t.userId, t.userId, 50 + i));
  requestLogs(db).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const mockModule: MockModule = { name: "apikeys", seed, routes };

export { mockModule as module };
