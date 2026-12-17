/**
 * Mock developer portal (`/organizations/:orgId/developer/*`): overview, API request logs, OAuth
 * app registrations (client secret shown once, rotatable) and the caller's personal access tokens
 * (stored in `apiKeys` with kind PERSONAL). Mirrors
 * services/authentication-service/src/foundation/developer.
 */
import type { ApiLogRow, DeveloperOverview, OAuthApp, OAuthAppWithSecret } from "@/modules/developer/types";
import { API_URL } from "@/services/api/client";
import { badRequest, daysAgo, inDateRange, notFound, nowIso, paginate, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import { table, type MockDb } from "../core/tables";
import data from "../data/developer.json";
import { assertGrantable, createKey, deleteKey, grantableScopes, keyStatus, keys, listKeys, randomToken, requestLogs, revokeKey, type KeyScope } from "./apikeys";
import { dispatchWebhookEvent, webhooks } from "./webhooks";

/** Table `oauthApps`. Only an 8-character fingerprint of the client secret is kept. */
export interface OAuthAppRow {
  id: string;
  organizationId: string;
  name: string;
  description: string | null;
  homepageUrl: string | null;
  clientId: string;
  secretFingerprint: string;
  redirectUris: string[];
  scopes: string[];
  revokedAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
}

export const oauthApps = (db: MockDb) => table<OAuthAppRow>(db, "oauthApps");

const appView = (a: OAuthAppRow): OAuthApp => ({
  id: a.id,
  name: a.name,
  description: a.description,
  homepageUrl: a.homepageUrl,
  clientId: a.clientId,
  redirectUris: [...a.redirectUris],
  scopes: [...a.scopes],
  revokedAt: a.revokedAt,
  createdAt: a.createdAt,
  updatedAt: a.updatedAt,
});

const auditShape = (a: OAuthAppRow): Record<string, unknown> => ({ ...appView(a), fingerprint: a.secretFingerprint });

const hex = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => b.toString(16).padStart(2, "0")).join("");

function generateClientSecret() {
  const secret = `wncs_${randomToken(43)}`;
  return { secret, fingerprint: hex(4) };
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function validateRedirectUri(raw: unknown): string {
  const uri = String(raw ?? "").trim();
  const bad = (message: string) => badRequest(message, "REDIRECT_URI_INVALID", { field: "redirectUris", uri });
  let url: URL;
  try {
    url = new URL(uri);
  } catch {
    throw bad(`"${uri}" is not an absolute URL`);
  }
  if (uri.includes("*")) throw bad("Wildcards are not allowed in redirect URIs");
  if (url.hash) throw bad("Redirect URIs cannot contain a #fragment");
  if (url.username || url.password) throw bad("Redirect URIs cannot contain credentials");
  if (url.protocol === "http:" && !LOOPBACK_HOSTS.has(url.hostname)) throw bad("Use https:// (plain http is only allowed for localhost)");
  if (url.protocol !== "https:" && url.protocol !== "http:") throw bad("Redirect URIs must use https://");
  return url.toString();
}

function validateHomepage(raw: unknown): string | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  try {
    const url = new URL(String(raw));
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error();
    return url.toString();
  } catch {
    throw badRequest("Enter a full homepage URL starting with https://", "HOMEPAGE_URL_INVALID", { field: "homepageUrl" });
  }
}

function validName(value: unknown) {
  const name = typeof value === "string" ? value.trim() : "";
  if (name.length < 2 || name.length > 80) throw badRequest("Name must be 2–80 characters", "VALIDATION_FAILED", { field: "name" });
  return name;
}

function redirectList(value: unknown) {
  if (!Array.isArray(value) || value.length === 0) throw badRequest("Add at least one redirect URI", "VALIDATION_FAILED", { field: "redirectUris" });
  if (value.length > 10) throw badRequest("Use at most 10 redirect URIs", "VALIDATION_FAILED", { field: "redirectUris" });
  return [...new Set(value.map(validateRedirectUri))];
}

function scopeList(value: unknown) {
  if (!Array.isArray(value) || value.some((s) => typeof s !== "string")) throw badRequest("scopes must be a list of permission keys", "VALIDATION_FAILED", { field: "scopes" });
  return [...new Set(value as string[])];
}

function requireApp(ctx: OrgContext, id: string) {
  const a = oauthApps(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!a) throw notFound("OAuth app", "OAUTH_APP_NOT_FOUND");
  return a;
}

function emit(ctx: OrgContext, type: string, description: string, a: OAuthAppRow) {
  const eventData = { id: a.id, name: a.name, clientId: a.clientId };
  logActivity(ctx, { category: type.endsWith("secret_rotated") ? "SECURITY" : "API", action: type, description, target: { type: "oauth_app", id: a.id }, metadata: eventData });
  dispatchWebhookEvent(ctx, type, eventData);
}

/* ── overview and logs ──────────────────────────────────────────────────── */

function overview(ctx: OrgContext): DeveloperOverview {
  const origin = API_URL.replace(/\/api\/v\d+$/, "");
  const since = Date.now() - 86_400_000;
  const orgKeys = keys(ctx.db).filter((k) => k.organizationId === ctx.organizationId && keyStatus(k) === "ACTIVE");
  const recent = requestLogs(ctx.db).filter((r) => r.organizationId === ctx.organizationId && Date.parse(r.createdAt) >= since);
  return {
    organizationId: ctx.organizationId,
    apiBaseUrl: API_URL,
    organizationBaseUrl: `${API_URL}/organizations/${ctx.organizationId}`,
    docsUrl: `${origin}/docs`,
    openApiUrl: `${origin}/docs/json`,
    authentication: { apiKeyHeader: "x-api-key", bearer: "Authorization: Bearer <access token or wnk_ key>", organizationHeader: "x-organization-id" },
    counts: {
      apiKeys: orgKeys.filter((k) => k.kind === "ORGANIZATION").length,
      personalTokens: orgKeys.filter((k) => k.kind === "PERSONAL" && k.userId === ctx.user.id).length,
      oauthApps: oauthApps(ctx.db).filter((a) => a.organizationId === ctx.organizationId).length,
      webhooks: webhooks(ctx.db).filter((w) => w.organizationId === ctx.organizationId).length,
      requests24h: recent.length,
      errors24h: recent.filter((r) => r.statusCode >= 400).length,
    },
  };
}

const STATUS_RANGES: Record<string, [number, number]> = { "2xx": [200, 299], "3xx": [300, 399], "4xx": [400, 499], "5xx": [500, 599] };

function logs(ctx: OrgContext) {
  const method = qs.str(ctx.query, "method")?.toUpperCase();
  const range = STATUS_RANGES[qs.str(ctx.query, "statusClass") ?? ""];
  const apiKeyId = qs.str(ctx.query, "apiKeyId");
  const search = qs.str(ctx.query, "search")?.toLowerCase();
  const from = qs.str(ctx.query, "from");
  const to = qs.str(ctx.query, "to");
  const byId = new Map(keys(ctx.db).map((k) => [k.id, k]));
  const rows = requestLogs(ctx.db).filter(
    (r) =>
      r.organizationId === ctx.organizationId &&
      (!method || r.method === method) &&
      (!range || (r.statusCode >= range[0] && r.statusCode <= range[1])) &&
      (!apiKeyId || r.apiKeyId === apiKeyId) &&
      (!search || r.path.toLowerCase().includes(search)) &&
      inDateRange(r.createdAt, from, to),
  );
  const page = paginate(rows, { ...ctx.query, sort: "createdAt", order: "desc" }, { sorters: { createdAt: (r) => r.createdAt } });
  return {
    ...page,
    items: page.items.map((r): ApiLogRow => {
      const k = r.apiKeyId ? byId.get(r.apiKeyId) : undefined;
      return {
        id: r.id,
        method: r.method,
        path: r.path,
        statusCode: r.statusCode,
        durationMs: r.durationMs,
        ip: r.ip,
        userAgent: r.userAgent,
        requestId: r.requestId,
        apiKey: k ? { id: k.id, name: k.name, prefix: k.prefix, kind: k.kind } : null,
        createdAt: r.createdAt,
      };
    }),
  };
}

/* ── routes ─────────────────────────────────────────────────────────────── */

function routes(r: Router) {
  const P = { permission: "developer:access" };
  const personal = (ctx: OrgContext): KeyScope => ({ kind: "PERSONAL", userId: ctx.user.id });

  r.org.get("/developer/overview", overview, P);
  r.org.get("/developer/logs", logs, P);

  r.org.get("/developer/tokens", (ctx) => listKeys(ctx, personal(ctx)), P);
  r.org.get("/developer/tokens/scopes", grantableScopes, P);
  r.org.post("/developer/tokens", (ctx) => createKey(ctx, personal(ctx)), P);
  r.org.post("/developer/tokens/:tokenId/revoke", (ctx) => revokeKey(ctx, personal(ctx), ctx.params.tokenId!), P);
  r.org.delete("/developer/tokens/:tokenId", (ctx) => deleteKey(ctx, personal(ctx), ctx.params.tokenId!), P);

  r.org.get(
    "/developer/oauth-apps",
    (ctx) =>
      oauthApps(ctx.db)
        .filter((a) => a.organizationId === ctx.organizationId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(appView),
    P,
  );

  r.org.get("/developer/oauth-apps/:appId", (ctx) => appView(requireApp(ctx, ctx.params.appId!)), P);

  r.org.post(
    "/developer/oauth-apps",
    (ctx): OAuthAppWithSecret => {
      const b = ctx.body as Record<string, unknown>;
      const name = validName(b.name);
      const scopes = scopeList(b.scopes ?? []);
      assertGrantable(ctx, scopes);
      const redirectUris = redirectList(b.redirectUris);
      const { secret, fingerprint } = generateClientSecret();
      const now = nowIso();
      const row: OAuthAppRow = {
        id: uid("oap"),
        organizationId: ctx.organizationId,
        name,
        description: typeof b.description === "string" && b.description.trim() ? b.description.trim().slice(0, 500) : null,
        homepageUrl: validateHomepage(b.homepageUrl) ?? null,
        clientId: `wnc_${hex(16)}`,
        secretFingerprint: fingerprint,
        redirectUris,
        scopes,
        revokedAt: null,
        createdById: ctx.user.id,
        createdAt: now,
        updatedAt: now,
      };
      oauthApps(ctx.db).unshift(row);
      logAudit(ctx, { module: "Developer", action: "CREATE", entityType: "OAuthApp", entityId: row.id, newValue: auditShape(row) });
      emit(ctx, "oauth_app.created", `Registered OAuth app "${row.name}"`, row);
      return { app: appView(row), clientSecret: secret };
    },
    P,
  );

  r.org.patch(
    "/developer/oauth-apps/:appId",
    (ctx) => {
      const a = requireApp(ctx, ctx.params.appId!);
      const b = ctx.body as Record<string, unknown>;
      const before = auditShape(a);
      const scopes = b.scopes !== undefined ? scopeList(b.scopes) : undefined;
      if (scopes) assertGrantable(ctx, scopes.filter((s) => !a.scopes.includes(s)));
      const homepageUrl = validateHomepage(b.homepageUrl);
      if (b.name !== undefined) a.name = validName(b.name);
      if (b.description !== undefined) a.description = typeof b.description === "string" && b.description.trim() ? b.description.trim().slice(0, 500) : null;
      if (homepageUrl !== undefined) a.homepageUrl = homepageUrl;
      if (b.redirectUris !== undefined) a.redirectUris = redirectList(b.redirectUris);
      if (scopes !== undefined) a.scopes = scopes;
      a.updatedAt = nowIso();
      logAudit(ctx, { module: "Developer", action: "UPDATE", entityType: "OAuthApp", entityId: a.id, oldValue: before, newValue: auditShape(a) });
      emit(ctx, "oauth_app.updated", `Updated OAuth app "${a.name}"`, a);
      return appView(a);
    },
    P,
  );

  r.org.post(
    "/developer/oauth-apps/:appId/rotate-secret",
    (ctx): OAuthAppWithSecret => {
      const a = requireApp(ctx, ctx.params.appId!);
      const before = auditShape(a);
      const { secret, fingerprint } = generateClientSecret();
      a.secretFingerprint = fingerprint;
      a.updatedAt = nowIso();
      logAudit(ctx, { module: "Developer", action: "UPDATE", entityType: "OAuthApp", entityId: a.id, oldValue: before, newValue: auditShape(a) });
      emit(ctx, "oauth_app.secret_rotated", `Rotated the client secret of OAuth app "${a.name}"`, a);
      return { app: appView(a), clientSecret: secret };
    },
    P,
  );

  r.org.delete(
    "/developer/oauth-apps/:appId",
    (ctx) => {
      const a = requireApp(ctx, ctx.params.appId!);
      const rows = oauthApps(ctx.db);
      rows.splice(rows.indexOf(a), 1);
      logAudit(ctx, { module: "Developer", action: "DELETE", entityType: "OAuthApp", entityId: a.id, oldValue: auditShape(a) });
      emit(ctx, "oauth_app.deleted", `Deleted OAuth app "${a.name}"`, a);
      return { success: true };
    },
    P,
  );
}

/* ── seed ───────────────────────────────────────────────────────────────── */

function seed(db: MockDb) {
  // Personal access tokens and request logs are seeded with the API keys (apikeys module).
  oauthApps(db).push(
    ...data.oauthApps.map((a, i) => ({
      id: a.id,
      organizationId: DEMO_ORG_ID,
      name: a.name,
      description: a.description,
      homepageUrl: a.homepageUrl,
      clientId: `wnc_${["5f3a9c1eb71e04d2c98fa6355e10a7b2", "0c4d82e19fa3b6d7e2c10f5a9b84d3e6", "e81b2f6ac03d47950b1c6e2fd8a49c70"][i] ?? hex(16)}`,
      secretFingerprint: ["3f9a1c7e", "b20d44e1", "7c6e0f92"][i] ?? "00000000",
      redirectUris: a.redirectUris,
      scopes: a.scopes,
      revokedAt: null,
      createdById: a.createdBy,
      createdAt: daysAgo(a.createdDaysAgo, 4),
      updatedAt: daysAgo(Math.max(1, a.createdDaysAgo - 5)),
    })),
  );
}

const mockModule: MockModule = { name: "developer", seed, routes };

export { mockModule as module };
