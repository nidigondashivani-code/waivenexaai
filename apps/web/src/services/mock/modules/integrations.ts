/**
 * Mock integrations (`/organizations/:orgId/integrations/*`): the provider catalog with each
 * organization's connection status. Nothing talks to the real providers: connecting stores masked
 * credential hints and marks the connection CONNECTED; the OAuth flow skips the consent screen and
 * comes straight back to the integrations page with `?provider=&result=connected`. A secret value
 * containing "invalid" or "fail" simulates a provider rejecting the credentials. Mirrors
 * services/authentication-service/src/foundation/integrations.
 */
import type { IntegrationField, IntegrationProvider, IntegrationStatus, ReconnectResult } from "@/modules/foundation/integrations/types";
import { routes as appRoutes } from "@/config/routes";
import { badRequest, conflict, daysAgo, minutesAgo, notFound, nowIso, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import { table, type MockDb } from "../core/tables";
import { userSummary } from "../core/views";
import data from "../data/integrations.json";
import { dispatchWebhookEvent } from "./webhooks";

type ProviderDef = Omit<IntegrationProvider, "connection" | "oauthConfigured" | "fields"> & {
  fields: (IntegrationField & { pattern?: string; patternFlags?: string; patternMessage?: string })[];
};

export const PROVIDERS = data.providers as ProviderDef[];

/** Table `integrations`: one row per organization and provider that was ever connected. */
export interface IntegrationRow {
  id: string;
  organizationId: string;
  /** Provider key, e.g. "slack" */
  provider: string;
  status: IntegrationStatus;
  accountLabel: string | null;
  scopes: string[];
  config: Record<string, string>;
  /** Masked secret values; empty when no credentials are stored */
  credentialHints: Record<string, string>;
  connectedById: string | null;
  connectedAt: string | null;
  tokenExpiresAt: string | null;
  lastCheckedAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
  /** Mock only: the stored credentials are "rejected" by the provider until replaced. */
  failing?: boolean;
}

export const integrations = (db: MockDb) => table<IntegrationRow>(db, "integrations");

const mask = (v: string) => (v.length <= 8 ? "••••••••" : `${v.slice(0, 4)}••••${v.slice(-4)}`);
const hasCredentials = (row: IntegrationRow | undefined) => !!row && row.status !== "DISCONNECTED";

function providerDef(key: string): ProviderDef {
  const def = PROVIDERS.find((p) => p.key === key);
  if (!def) throw notFound(`Integration "${key}"`, "INTEGRATION_NOT_FOUND");
  return def;
}

const findRow = (ctx: OrgContext, key: string) => integrations(ctx.db).find((r) => r.organizationId === ctx.organizationId && r.provider === key);

function view(db: MockDb, def: ProviderDef, row: IntegrationRow | undefined): IntegrationProvider {
  return {
    key: def.key,
    name: def.name,
    category: def.category,
    description: def.description,
    authType: def.authType,
    fields: def.fields.map(({ pattern: _p, patternFlags: _f, patternMessage: _m, ...f }) => f),
    scopes: [...def.scopes],
    docsUrl: def.docsUrl,
    brandColor: def.brandColor,
    // The mock "server" has client credentials for every OAuth provider.
    oauthConfigured: true,
    supportsTest: def.supportsTest,
    connection: row
      ? {
          id: row.id,
          status: row.status,
          accountLabel: row.accountLabel,
          scopes: [...row.scopes],
          config: { ...row.config },
          credentialHints: { ...row.credentialHints },
          connectedBy: userSummary(db, row.connectedById),
          connectedAt: row.connectedAt,
          tokenExpiresAt: row.tokenExpiresAt,
          lastCheckedAt: row.lastCheckedAt,
          lastError: row.lastError,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        }
      : null,
  };
}

const auditShape = (row: IntegrationRow): Record<string, unknown> => {
  const { failing: _f, credentialHints: _c, ...rest } = row;
  return structuredClone(rest);
};

/** Required / format checks; blank secrets keep the stored value (like the API). */
function validateFields(def: ProviderDef, input: unknown, before: IntegrationRow | undefined) {
  const fields = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const errors: Record<string, string> = {};
  const known = new Set(def.fields.map((f) => f.key));
  for (const k of Object.keys(fields)) if (!known.has(k)) errors[k] = "Unknown field";
  const config: Record<string, string> = {};
  const secrets: Record<string, string> = {};
  const keptSecrets: Record<string, string> = {};
  for (const f of def.fields) {
    const raw = fields[f.key];
    if (raw !== undefined && raw !== null && typeof raw !== "string") {
      errors[f.key] = `${f.label} must be text`;
      continue;
    }
    let value = (raw ?? "").trim();
    if (!value && f.secret && hasCredentials(before) && before!.credentialHints[f.key]) {
      keptSecrets[f.key] = before!.credentialHints[f.key]!;
      continue;
    }
    if (!value && !f.secret) value = before?.config[f.key] ?? "";
    if (!value) {
      if (f.required) errors[f.key] = `${f.label} is required`;
      continue;
    }
    if (value.length > 4000) errors[f.key] = `${f.label} is too long`;
    else if (f.pattern && !new RegExp(f.pattern, f.patternFlags).test(value)) errors[f.key] = f.patternMessage ?? `${f.label} is not valid`;
    (f.secret ? secrets : config)[f.key] = value;
  }
  if (Object.keys(errors).length) throw badRequest("Some fields are missing or invalid", "INTEGRATION_INVALID_FIELDS", { fields: errors });
  return { config, secrets, keptSecrets };
}

const rejects = (secrets: Record<string, string>) => Object.values(secrets).some((v) => /invalid|fail/i.test(v));

/** The account label a live check would report. */
function accountLabelFor(ctx: OrgContext, def: ProviderDef, config: Record<string, string>, secrets: Record<string, string>): string | null {
  const host = (u: string | undefined) => {
    try {
      return u ? new URL(u).hostname : null;
    } catch {
      return null;
    }
  };
  switch (def.key) {
    case "stripe":
      return /_live_/.test(secrets.secretKey ?? "") ? "Live mode" : "Test mode";
    case "razorpay":
      return (config.keyId ?? "").startsWith("rzp_live_") ? "Live mode" : "Test mode";
    case "twilio":
      return `${ctx.org.name} (Twilio)`;
    case "whatsapp":
      return `${ctx.org.name} · WhatsApp Business`;
    case "rest-api":
      return host(config.baseUrl);
    case "webhook":
      return host(config.url);
    case "slack":
      return ctx.org.name;
    case "meta":
      return `${ctx.org.name} (Facebook Page)`;
    case "hubspot":
      return "Portal 48213377";
    case "custom-oauth":
      return host(config.authorizeUrl);
    default:
      return ctx.user.email;
  }
}

function record(ctx: OrgContext, def: ProviderDef, before: IntegrationRow | undefined, beforeShape: Record<string, unknown> | null, after: IntegrationRow) {
  if (beforeShape) logAudit(ctx, { module: "Integrations", action: "UPDATE", entityType: "Integration", entityId: after.id, oldValue: beforeShape, newValue: auditShape(after) });
  else logAudit(ctx, { module: "Integrations", action: "CREATE", entityType: "Integration", entityId: after.id, newValue: auditShape(after) });
  const type = before?.status === "CONNECTED" ? "integration.updated" : "integration.connected";
  const eventData = { id: after.id, provider: def.key, providerName: def.name, status: after.status, accountLabel: after.accountLabel };
  logActivity(ctx, {
    category: "API",
    action: type,
    description: type === "integration.updated" ? `Updated the ${def.name} integration` : `Connected ${def.name}`,
    target: { type: "integration", id: after.id },
    metadata: eventData,
  });
  dispatchWebhookEvent(ctx, type, eventData);
}

/** Create or update the organization's row for `def`. */
function upsert(ctx: OrgContext, def: ProviderDef, patch: Partial<IntegrationRow>): { before: IntegrationRow | undefined; beforeShape: Record<string, unknown> | null; row: IntegrationRow } {
  const existing = findRow(ctx, def.key);
  const beforeShape = existing ? auditShape(existing) : null;
  const before = existing ? structuredClone(existing) : undefined;
  const now = nowIso();
  const row =
    existing ??
    integrations(ctx.db)[
      integrations(ctx.db).push({
        id: uid("int"),
        organizationId: ctx.organizationId,
        provider: def.key,
        status: "PENDING",
        accountLabel: null,
        scopes: [],
        config: {},
        credentialHints: {},
        connectedById: null,
        connectedAt: null,
        tokenExpiresAt: null,
        lastCheckedAt: null,
        lastError: null,
        createdAt: now,
        updatedAt: now,
      }) - 1
    ]!;
  Object.assign(row, patch, { updatedAt: now });
  return { before, beforeShape, row };
}

/** Connect through the (skipped) OAuth consent screen. */
function oauthConnect(ctx: OrgContext, def: ProviderDef, fields?: unknown) {
  const before = findRow(ctx, def.key);
  let config: Record<string, string> = {};
  let hints: Record<string, string> = {};
  if (def.fields.length) {
    const v = validateFields(def, fields, before);
    config = v.config;
    hints = { ...v.keptSecrets, ...Object.fromEntries(Object.entries(v.secrets).map(([k, s]) => [k, mask(s)])) };
  }
  if (def.key === "slack") config = { teamName: ctx.org.name, teamId: "T04WNXA2K" };
  if (def.key === "salesforce") config = { instanceUrl: "https://waivenexa.my.salesforce.com" };
  if (def.key === "zoho") config = { apiDomain: "https://www.zohoapis.in" };
  const now = nowIso();
  const scopes = def.fields.length ? (config.scopes ?? "").split(/[\s,]+/).filter(Boolean) : def.scopes;
  const { before: prev, beforeShape, row } = upsert(ctx, def, {
    status: "CONNECTED",
    accountLabel: accountLabelFor(ctx, def, config, {}),
    config,
    credentialHints: hints,
    scopes,
    connectedById: ctx.user.id,
    connectedAt: now,
    tokenExpiresAt: ["slack"].includes(def.key) ? null : new Date(Date.now() + 3_600_000).toISOString(),
    lastCheckedAt: now,
    lastError: null,
    failing: false,
  });
  record(ctx, def, prev, beforeShape, row);
  const qsParams = new URLSearchParams({ provider: def.key, result: "connected" });
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}${appRoutes.integrations}?${qsParams.toString()}`;
}

/** Simulated live check: updates status and reports a provider error on failure. */
function verify(ctx: OrgContext, def: ProviderDef, row: IntegrationRow) {
  const before = auditShape(row);
  const prevStatus = row.status;
  const expired = !!row.tokenExpiresAt && Date.parse(row.tokenExpiresAt) < Date.now() && def.authType === "oauth2";
  const error = row.failing
    ? (row.lastError ?? `${def.name} rejected the stored credentials.`)
    : expired && row.provider === "hubspot"
      ? "The access token expired and no refresh token was granted. Reconnect the integration."
      : null;
  if (expired && !error) row.tokenExpiresAt = new Date(Date.now() + 3_600_000).toISOString();
  Object.assign(row, { status: error ? "ERROR" : "CONNECTED", lastCheckedAt: nowIso(), lastError: error, updatedAt: nowIso() });
  if (row.status !== prevStatus) logAudit(ctx, { module: "Integrations", action: "UPDATE", entityType: "Integration", entityId: row.id, oldValue: before, newValue: auditShape(row) });
  if (error && prevStatus !== "ERROR") {
    const eventData = { id: row.id, provider: def.key, providerName: def.name, status: row.status, error };
    logActivity(ctx, { category: "SYSTEM", action: "integration.error", description: `${def.name} reported an error: ${error}`, target: { type: "integration", id: row.id }, metadata: eventData });
    dispatchWebhookEvent(ctx, "integration.error", eventData);
  }
  return row;
}

function requireConnected(ctx: OrgContext, def: ProviderDef) {
  const row = findRow(ctx, def.key);
  if (!hasCredentials(row)) throw conflict(`${def.name} is not connected`, "INTEGRATION_NOT_CONNECTED");
  return row!;
}

/* ── routes ─────────────────────────────────────────────────────────────── */

function routes(r: Router) {
  r.org.get(
    "/integrations",
    (ctx) => {
      const category = qs.str(ctx.query, "category")?.toLowerCase();
      const needle = qs.str(ctx.query, "search")?.toLowerCase();
      const rows = new Map(integrations(ctx.db).filter((x) => x.organizationId === ctx.organizationId).map((x) => [x.provider, x]));
      return PROVIDERS.filter(
        (p) => (!category || p.category.toLowerCase() === category) && (!needle || [p.name, p.description, p.category, p.key].some((s) => s.toLowerCase().includes(needle))),
      ).map((p) => view(ctx.db, p, rows.get(p.key)));
    },
    { permission: "integration:read" },
  );

  r.org.get("/integrations/:provider", (ctx) => view(ctx.db, providerDef(ctx.params.provider!), findRow(ctx, ctx.params.provider!)), { permission: "integration:read" });

  r.org.post(
    "/integrations/:provider/connect",
    (ctx) => {
      const def = providerDef(ctx.params.provider!);
      if (def.authType === "oauth2") throw badRequest(`${def.name} connects with OAuth. Use the OAuth flow instead.`, "INTEGRATION_OAUTH_REQUIRED");
      const existing = findRow(ctx, def.key);
      const { config, secrets, keptSecrets } = validateFields(def, ctx.body?.fields, existing);
      if (rejects(secrets)) throw badRequest(`${def.name} rejected these credentials (HTTP 401). Check them and try again.`, "INTEGRATION_VERIFICATION_FAILED");
      const now = nowIso();
      const accountLabel = typeof ctx.body?.accountLabel === "string" && ctx.body.accountLabel.trim() ? ctx.body.accountLabel.trim().slice(0, 120) : null;
      const { before, beforeShape, row } = upsert(ctx, def, {
        status: "CONNECTED",
        accountLabel: accountLabel ?? accountLabelFor(ctx, def, config, secrets) ?? existing?.accountLabel ?? null,
        config,
        credentialHints: { ...keptSecrets, ...Object.fromEntries(Object.entries(secrets).map(([k, v]) => [k, mask(v)])) },
        scopes: [...def.scopes],
        connectedById: ctx.user.id,
        connectedAt: existing?.status === "CONNECTED" ? (existing.connectedAt ?? now) : now,
        tokenExpiresAt: null,
        lastCheckedAt: now,
        lastError: null,
        failing: false,
      });
      record(ctx, def, before, beforeShape, row);
      return view(ctx.db, def, row);
    },
    { permission: "integration:manage" },
  );

  r.org.post(
    "/integrations/:provider/oauth/start",
    (ctx) => {
      const def = providerDef(ctx.params.provider!);
      if (def.authType !== "oauth2") throw badRequest(`${def.name} does not use OAuth. Connect it with credentials.`, "INTEGRATION_OAUTH_NOT_SUPPORTED");
      return { authorizeUrl: oauthConnect(ctx, def, ctx.body?.fields) };
    },
    { permission: "integration:manage" },
  );

  r.org.post(
    "/integrations/:provider/test",
    (ctx) => {
      const def = providerDef(ctx.params.provider!);
      return view(ctx.db, def, verify(ctx, def, requireConnected(ctx, def)));
    },
    { permission: "integration:manage" },
  );

  r.org.post(
    "/integrations/:provider/reconnect",
    (ctx): ReconnectResult => {
      const def = providerDef(ctx.params.provider!);
      if (def.authType === "oauth2") {
        const row = findRow(ctx, def.key);
        if (def.fields.length && !hasCredentials(row)) throw conflict(`Connect ${def.name} first: its client details are not stored.`, "INTEGRATION_NOT_CONNECTED");
        const authorizeUrl = oauthConnect(ctx, def, def.fields.length ? { ...row!.config } : undefined);
        return { authorizeUrl, provider: view(ctx.db, def, findRow(ctx, def.key)) };
      }
      const row = requireConnected(ctx, def);
      const prev = row.status;
      verify(ctx, def, row);
      if (row.status === "CONNECTED" && prev !== "CONNECTED")
        logActivity(ctx, { category: "API", action: "integration.updated", description: `Reconnected ${def.name}`, target: { type: "integration", id: row.id } });
      return { authorizeUrl: null, provider: view(ctx.db, def, row) };
    },
    { permission: "integration:manage" },
  );

  r.org.delete(
    "/integrations/:provider",
    (ctx) => {
      const def = providerDef(ctx.params.provider!);
      const row = findRow(ctx, def.key);
      if (!row || row.status === "DISCONNECTED") throw notFound(`${def.name} connection`, "INTEGRATION_NOT_CONNECTED");
      const before = auditShape(row);
      Object.assign(row, { status: "DISCONNECTED", credentialHints: {}, tokenExpiresAt: null, lastError: null, failing: false, updatedAt: nowIso() });
      logAudit(ctx, { module: "Integrations", action: "UPDATE", entityType: "Integration", entityId: row.id, oldValue: before, newValue: auditShape(row) });
      const eventData = { id: row.id, provider: def.key, providerName: def.name, status: row.status, accountLabel: row.accountLabel };
      logActivity(ctx, { category: "API", action: "integration.disconnected", description: `Disconnected ${def.name}`, target: { type: "integration", id: row.id }, metadata: eventData });
      dispatchWebhookEvent(ctx, "integration.disconnected", eventData);
      return view(ctx.db, def, row);
    },
    { permission: "integration:manage" },
  );
}

/* ── seed ───────────────────────────────────────────────────────────────── */

function seed(db: MockDb) {
  const rows = integrations(db);
  data.connections.forEach((c, i) => {
    const def = PROVIDERS.find((p) => p.key === c.provider)!;
    rows.push({
      id: `int_seed_${c.provider.replace(/-/g, "_")}`,
      organizationId: DEMO_ORG_ID,
      provider: c.provider,
      status: c.status as IntegrationStatus,
      accountLabel: c.accountLabel,
      scopes: [...def.scopes],
      config: c.config as Record<string, string>,
      credentialHints: c.credentialHints as Record<string, string>,
      connectedById: c.connectedBy,
      connectedAt: daysAgo(c.connectedDaysAgo, i),
      tokenExpiresAt: c.tokenExpiresInMinutes === null ? null : minutesAgo(-c.tokenExpiresInMinutes),
      lastCheckedAt: c.lastCheckedMinutesAgo === null ? null : minutesAgo(c.lastCheckedMinutesAgo),
      lastError: c.lastError,
      createdAt: daysAgo(c.connectedDaysAgo, i),
      updatedAt: c.lastCheckedMinutesAgo === null ? daysAgo(c.connectedDaysAgo) : minutesAgo(c.lastCheckedMinutesAgo),
      failing: "failing" in c ? !!c.failing : false,
    });
  });
}

const mockModule: MockModule = { name: "integrations", seed, routes };

export { mockModule as module };
