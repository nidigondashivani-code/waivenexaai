/**
 * Mock webhooks (`/organizations/:orgId/webhooks/*`): endpoints CRUD, the event catalog, delivery
 * log with detail / redeliver, test sends and secret rotation. Nothing leaves the browser: delivery
 * outcomes are simulated per endpoint (URLs containing "fail", "down" or "unreachable" fail).
 * `dispatchWebhookEvent()` fans an event out to subscribed endpoints, so other modules' actions show
 * up in the delivery log. Mirrors services/authentication-service/src/foundation/webhooks.
 */
import type { DeliveryStatus, Webhook, WebhookBackoff, WebhookDelivery, WebhookDeliveryDetail, WebhookDetail, WebhookEventCatalog, WebhookStatus, WebhookWithSecret } from "@/modules/developer/webhooks/types";
import { badRequest, daysAgo, minutesAgo, notFound, nowIso, paginate, prng, qs, uid } from "../http";
import type { MockModule, OrgContext, Router } from "../router";
import { logActivity, logAudit } from "../core/logs";
import { DEMO_ORG_ID } from "../core/seed";
import { table, type MockDb } from "../core/tables";
import data from "../data/webhooks.json";

/* ── tables ─────────────────────────────────────────────────────────────── */

/** Table `webhooks`. The signing secret is never stored, only its 12-character prefix. */
export interface WebhookRow {
  id: string;
  organizationId: string;
  url: string;
  description: string | null;
  events: string[];
  status: WebhookStatus;
  secretPrefix: string;
  maxAttempts: number;
  backoff: WebhookBackoff;
  backoffBaseSeconds: number;
  timeoutMs: number;
  headers: Record<string, string>;
  consecutiveFailures: number;
  lastDeliveryAt: string | null;
  lastSuccessAt: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  /** Mock only: how simulated deliveries turn out. */
  simulate: "ok" | "flaky" | "down";
}

/** Table `webhookDeliveries`. */
export interface WebhookDeliveryRow {
  id: string;
  organizationId: string;
  webhookId: string;
  eventId: string;
  event: string;
  status: DeliveryStatus;
  attempts: number;
  responseStatus: number | null;
  durationMs: number | null;
  error: string | null;
  nextAttemptAt: string | null;
  deliveredAt: string | null;
  payload: WebhookEnvelope;
  responseBody: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookEnvelope {
  id: string;
  type: string;
  createdAt: string;
  organizationId: string;
  actor: { type: string; id: string | null; label: string | null } | null;
  data: Record<string, unknown>;
}

export const webhooks = (db: MockDb) => table<WebhookRow>(db, "webhooks");
export const deliveries = (db: MockDb) => table<WebhookDeliveryRow>(db, "webhookDeliveries");

/* ── catalog ────────────────────────────────────────────────────────────── */

const SIGNATURE_HEADER = "X-WaiveNexa-Signature";
const EVENT_HEADER = "X-WaiveNexa-Event";
const DELIVERY_HEADER = "X-WaiveNexa-Delivery";
const USER_AGENT = "WaiveNexa-Webhooks/1.0";
const EVENT_TYPES = new Set(data.events.map((e) => e.type));

function catalog(): WebhookEventCatalog {
  const groups = new Map<string, { type: string; description: string }[]>();
  for (const e of data.events) groups.set(e.group, [...(groups.get(e.group) ?? []), { type: e.type, description: e.description }]);
  return {
    wildcard: "*",
    groups: [...groups.entries()].map(([group, events]) => ({ group, events })),
    signature: { header: SIGNATURE_HEADER, eventHeader: EVENT_HEADER, deliveryHeader: DELIVERY_HEADER, algorithm: "HMAC-SHA256", format: 't=<unix seconds>,v1=<hex digest of "<t>.<raw body>">' },
  };
}

/* ── views ──────────────────────────────────────────────────────────────── */

function webhookView(w: WebhookRow): Webhook {
  return {
    id: w.id,
    url: w.url,
    description: w.description,
    events: [...w.events],
    status: w.status,
    secretPrefix: w.secretPrefix,
    maxAttempts: w.maxAttempts,
    backoff: w.backoff,
    backoffBaseSeconds: w.backoffBaseSeconds,
    timeoutMs: w.timeoutMs,
    headers: { ...w.headers },
    consecutiveFailures: w.consecutiveFailures,
    lastDeliveryAt: w.lastDeliveryAt,
    lastSuccessAt: w.lastSuccessAt,
    createdAt: w.createdAt,
    updatedAt: w.updatedAt,
  };
}

function deliveryView(db: MockDb, d: WebhookDeliveryRow): WebhookDelivery {
  return {
    id: d.id,
    webhookId: d.webhookId,
    webhookUrl: webhooks(db).find((w) => w.id === d.webhookId)?.url ?? null,
    eventId: d.eventId,
    event: d.event,
    status: d.status,
    attempts: d.attempts,
    responseStatus: d.responseStatus,
    durationMs: d.durationMs,
    error: d.error,
    nextAttemptAt: d.nextAttemptAt,
    deliveredAt: d.deliveredAt,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  };
}

function deliveryDetail(db: MockDb, w: WebhookRow, d: WebhookDeliveryRow): WebhookDeliveryDetail {
  return {
    ...deliveryView(db, d),
    webhookUrl: w.url,
    payload: structuredClone(d.payload),
    responseBody: d.responseBody,
    request: {
      method: "POST",
      url: w.url,
      headers: { ...w.headers, "Content-Type": "application/json", "User-Agent": USER_AGENT, [EVENT_HEADER]: d.event, [DELIVERY_HEADER]: d.id, [SIGNATURE_HEADER]: "t=<timestamp>,v1=<signature>" },
    },
  };
}

const auditShape = (w: WebhookRow): Record<string, unknown> => ({
  id: w.id,
  url: w.url,
  description: w.description,
  events: [...w.events],
  status: w.status,
  signingKeyPrefix: w.secretPrefix,
  maxAttempts: w.maxAttempts,
  backoff: w.backoff,
  backoffBaseSeconds: w.backoffBaseSeconds,
  timeoutMs: w.timeoutMs,
  headers: { ...w.headers },
});

/* ── validation ─────────────────────────────────────────────────────────── */

const HEADER_NAME = /^[A-Za-z0-9!#$%&'*+.^_`|~-]{1,100}$/;
const RESERVED_HEADERS = new Set(["host", "content-length", "content-type", "user-agent", "transfer-encoding", "connection", "expect", "upgrade", "te", "trailer"]);
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|\[?::1\]?$)|^172\.(1[6-9]|2\d|3[01])\./i;

function checkUrl(raw: unknown): string {
  const bad = (message: string, code = "WEBHOOK_URL_INVALID") => badRequest(message, code, { field: "url" });
  if (typeof raw !== "string" || !raw.trim()) throw bad("Enter the endpoint URL");
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw bad("Enter a full URL starting with https://");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw bad("Webhook URLs must use https://");
  if (url.username || url.password) throw bad("Webhook URLs cannot contain credentials");
  if (PRIVATE_HOST.test(url.hostname)) throw bad("Webhook URLs must point to a public address, not localhost or a private network", "WEBHOOK_URL_PRIVATE");
  return url.toString();
}

export function normalizeEvents(events: unknown): string[] {
  if (!Array.isArray(events) || events.length === 0 || events.some((e) => typeof e !== "string"))
    throw badRequest("Pick at least one event", "VALIDATION_FAILED", { field: "events" });
  if (events.includes("*")) return ["*"];
  const unknown = (events as string[]).filter((e) => !EVENT_TYPES.has(e));
  if (unknown.length) throw badRequest(`Unknown event type: ${unknown.join(", ")}`, "WEBHOOK_EVENT_UNKNOWN", { field: "events", events: unknown });
  return [...new Set(events as string[])].sort();
}

function normalizeHeaders(input: unknown): Record<string, string> {
  const bad = (message: string) => badRequest(message, "WEBHOOK_HEADERS_INVALID", { field: "headers" });
  if (!input || typeof input !== "object" || Array.isArray(input)) throw bad("Headers must be an object");
  const entries = Object.entries(input as Record<string, unknown>);
  if (entries.length > 20) throw bad("Use at most 20 custom headers");
  const out: Record<string, string> = {};
  for (const [name, value] of entries) {
    if (!HEADER_NAME.test(name)) throw bad(`"${name}" is not a valid header name`);
    const lower = name.toLowerCase();
    if (RESERVED_HEADERS.has(lower) || lower.startsWith("x-waivenexa-")) throw bad(`"${name}" is set by the platform and can't be overridden`);
    if (typeof value !== "string" || value.length > 1000 || /[\r\n\0]/.test(value)) throw bad(`The value of "${name}" must be a single-line string of up to 1000 characters`);
    out[name] = value;
  }
  return out;
}

function intIn(value: unknown, field: string, min: number, max: number): number | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) throw badRequest(`${field} must be between ${min} and ${max}`, "VALIDATION_FAILED", { field });
  return value;
}

const oneOf = <T extends string>(value: unknown, field: string, allowed: readonly T[]): T | undefined => {
  if (value === undefined) return undefined;
  if (!allowed.includes(value as T)) throw badRequest(`${field} must be one of ${allowed.join(", ")}`, "VALIDATION_FAILED", { field });
  return value as T;
};

const URL_SAFE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const randomToken = (length: number) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => URL_SAFE[b % 64]).join("");

const generateSecret = () => {
  const secret = `whsec_${randomToken(43)}`;
  return { secret, prefix: secret.slice(0, 12) };
};

const simulationFor = (url: string): WebhookRow["simulate"] => (/fail|down|unreachable|offline/i.test(url) ? "down" : "ok");

/* ── delivery simulation ────────────────────────────────────────────────── */

function backoffSeconds(w: WebhookRow, attempt: number) {
  if (w.backoff === "FIXED") return w.backoffBaseSeconds;
  if (w.backoff === "LINEAR") return w.backoffBaseSeconds * attempt;
  return w.backoffBaseSeconds * 2 ** (attempt - 1);
}

/** One simulated HTTP attempt: updates the delivery and the endpoint's health counters. */
function attempt(_db: MockDb, w: WebhookRow, d: WebhookDeliveryRow, opts: { manual: boolean; random?: () => number }) {
  const rnd = opts.random ?? Math.random;
  const fails = w.simulate === "down" || (w.simulate === "flaky" && rnd() < 0.3);
  const now = d.updatedAt && !opts.manual ? d.updatedAt : nowIso();
  d.attempts += 1;
  d.updatedAt = now;
  if (!fails) {
    d.status = "SUCCEEDED";
    d.responseStatus = rnd() < 0.85 ? 200 : 202;
    d.durationMs = Math.round(60 + rnd() * 380);
    d.responseBody = d.responseStatus === 200 ? '{"received":true}' : "";
    d.error = null;
    d.deliveredAt = now;
    d.nextAttemptAt = null;
    w.consecutiveFailures = 0;
    w.lastSuccessAt = now;
  } else {
    const timeout = w.simulate === "down" && rnd() < 0.5;
    d.responseStatus = timeout ? null : rnd() < 0.5 ? 503 : 500;
    d.durationMs = timeout ? w.timeoutMs : Math.round(200 + rnd() * 1800);
    d.responseBody = timeout ? null : d.responseStatus === 503 ? "<html><body><h1>503 Service Unavailable</h1></body></html>" : '{"error":"internal_error"}';
    d.error = timeout ? `Timed out after ${w.timeoutMs} ms` : `Endpoint responded with HTTP ${d.responseStatus}`;
    const canRetry = !opts.manual && d.attempts < w.maxAttempts && w.status === "ACTIVE";
    d.status = canRetry ? "RETRYING" : "FAILED";
    d.nextAttemptAt = canRetry ? new Date(Date.parse(now) + backoffSeconds(w, d.attempts) * 1000).toISOString() : null;
    w.consecutiveFailures += 1;
  }
  w.lastDeliveryAt = now;
}

function newDelivery(w: WebhookRow, envelope: WebhookEnvelope, createdAt = nowIso()): WebhookDeliveryRow {
  return {
    id: uid("whd"),
    organizationId: w.organizationId,
    webhookId: w.id,
    eventId: envelope.id,
    event: envelope.type,
    status: "PENDING",
    attempts: 0,
    responseStatus: null,
    durationMs: null,
    error: null,
    nextAttemptAt: null,
    deliveredAt: null,
    payload: envelope,
    responseBody: null,
    createdAt,
    updatedAt: createdAt,
  };
}

const subscribed = (w: WebhookRow, type: string) => w.status === "ACTIVE" && (w.events.includes("*") || w.events.includes(type));

/**
 * Deliver an organization event to every active endpoint subscribed to it (or to "*"). Other mock
 * modules may call this after their mutations: `dispatchWebhookEvent(ctx, "user.invited", { email })`.
 */
export function dispatchWebhookEvent(ctx: OrgContext, type: string, eventData: Record<string, unknown>) {
  if (!EVENT_TYPES.has(type)) return;
  const targets = webhooks(ctx.db).filter((w) => w.organizationId === ctx.organizationId && subscribed(w, type));
  if (!targets.length) return;
  const envelope: WebhookEnvelope = {
    id: uid("evt", 16),
    type,
    createdAt: nowIso(),
    organizationId: ctx.organizationId,
    actor: { type: ctx.actor.type, id: ctx.actor.user?.id ?? null, label: ctx.actor.label },
    data: eventData,
  };
  for (const w of targets) {
    const d = newDelivery(w, envelope);
    attempt(ctx.db, w, d, { manual: false });
    deliveries(ctx.db).unshift(d);
  }
}

/** Activity log entry + webhook fan-out for this module's own events. */
function emit(ctx: OrgContext, type: string, description: string, w: WebhookRow, extra: Record<string, unknown> = {}) {
  const eventData = { id: w.id, url: w.url, ...extra };
  logActivity(ctx, { category: type === "webhook.secret_rotated" ? "SECURITY" : "API", action: type, description, target: { type: "webhook", id: w.id }, metadata: eventData });
  dispatchWebhookEvent(ctx, type, eventData);
}

/* ── routes ─────────────────────────────────────────────────────────────── */

const SORTERS: Record<string, (w: WebhookRow) => string | number | null> = {
  createdAt: (w) => w.createdAt,
  updatedAt: (w) => w.updatedAt,
  url: (w) => w.url,
  status: (w) => w.status,
  lastDeliveryAt: (w) => w.lastDeliveryAt,
};

function requireWebhook(ctx: OrgContext, id: string) {
  const w = webhooks(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!w) throw notFound("Webhook", "WEBHOOK_NOT_FOUND");
  return w;
}

function requireDelivery(ctx: OrgContext, id: string) {
  const d = deliveries(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!d) throw notFound("Delivery", "DELIVERY_NOT_FOUND");
  return d;
}

function listDeliveries(ctx: OrgContext, webhookId?: string) {
  const status = qs.str(ctx.query, "status");
  const event = qs.str(ctx.query, "event");
  const search = qs.str(ctx.query, "search")?.toLowerCase();
  const rows = deliveries(ctx.db).filter(
    (d) =>
      d.organizationId === ctx.organizationId &&
      (!webhookId || d.webhookId === webhookId) &&
      (!status || d.status === status.toUpperCase()) &&
      (!event || d.event === event) &&
      (event || !search || d.event.toLowerCase().includes(search)),
  );
  const page = paginate(rows, { ...ctx.query, sort: "createdAt", order: "desc" }, { sorters: { createdAt: (d) => d.createdAt } });
  return { ...page, items: page.items.map((d) => deliveryView(ctx.db, d)) };
}

function routes(r: Router) {
  r.org.get(
    "/webhooks",
    (ctx) => {
      const status = qs.str(ctx.query, "status")?.toUpperCase();
      const search = qs.str(ctx.query, "search")?.toLowerCase();
      const rows = webhooks(ctx.db).filter(
        (w) =>
          w.organizationId === ctx.organizationId &&
          (!status || w.status === status) &&
          (!search || w.url.toLowerCase().includes(search) || (w.description ?? "").toLowerCase().includes(search)),
      );
      const page = paginate(rows, ctx.query, { sorters: SORTERS, defaultSort: "createdAt", defaultOrder: "desc" });
      return { ...page, items: page.items.map(webhookView) };
    },
    { permission: "webhook:read" },
  );

  r.org.get("/webhooks/events", () => catalog(), { permission: "webhook:read" });

  r.org.get("/webhooks/deliveries", (ctx) => listDeliveries(ctx, qs.str(ctx.query, "webhookId")), { permission: "webhook:read" });

  r.org.get(
    "/webhooks/deliveries/:deliveryId",
    (ctx) => {
      const d = requireDelivery(ctx, ctx.params.deliveryId!);
      return deliveryDetail(ctx.db, requireWebhook(ctx, d.webhookId), d);
    },
    { permission: "webhook:read" },
  );

  r.org.post(
    "/webhooks/deliveries/:deliveryId/redeliver",
    (ctx) => {
      const original = requireDelivery(ctx, ctx.params.deliveryId!);
      const w = requireWebhook(ctx, original.webhookId);
      const d = newDelivery(w, structuredClone(original.payload));
      attempt(ctx.db, w, d, { manual: true });
      deliveries(ctx.db).unshift(d);
      return deliveryDetail(ctx.db, w, d);
    },
    { permission: "webhook:update" },
  );

  r.org.post(
    "/webhooks",
    (ctx): WebhookWithSecret => {
      const b = ctx.body as Record<string, unknown>;
      const url = checkUrl(b.url);
      const description = typeof b.description === "string" && b.description.trim() ? b.description.trim().slice(0, 2000) : null;
      const { secret, prefix } = generateSecret();
      const now = nowIso();
      const row: WebhookRow = {
        id: uid("whk"),
        organizationId: ctx.organizationId,
        url,
        description,
        events: normalizeEvents(b.events),
        status: oneOf(b.status, "status", ["ACTIVE", "PAUSED", "DISABLED"] as const) ?? "ACTIVE",
        secretPrefix: prefix,
        maxAttempts: intIn(b.maxAttempts, "maxAttempts", 1, 20) ?? 6,
        backoff: oneOf(b.backoff, "backoff", ["FIXED", "LINEAR", "EXPONENTIAL"] as const) ?? "EXPONENTIAL",
        backoffBaseSeconds: intIn(b.backoffBaseSeconds, "backoffBaseSeconds", 5, 3600) ?? 30,
        timeoutMs: intIn(b.timeoutMs, "timeoutMs", 1000, 30000) ?? 10_000,
        headers: b.headers === undefined ? {} : normalizeHeaders(b.headers),
        consecutiveFailures: 0,
        lastDeliveryAt: null,
        lastSuccessAt: null,
        createdById: ctx.user.id,
        createdAt: now,
        updatedAt: now,
        simulate: simulationFor(url),
      };
      webhooks(ctx.db).unshift(row);
      logAudit(ctx, { module: "Webhooks", action: "CREATE", entityType: "Webhook", entityId: row.id, newValue: auditShape(row) });
      emit(ctx, "webhook.created", `Added webhook ${row.url}`, row, { events: row.events });
      return { webhook: webhookView(row), secret };
    },
    { permission: "webhook:create" },
  );

  r.org.get(
    "/webhooks/:webhookId",
    (ctx): WebhookDetail => {
      const w = requireWebhook(ctx, ctx.params.webhookId!);
      const since = Date.now() - 30 * 86_400_000;
      const recent = deliveries(ctx.db).filter((d) => d.webhookId === w.id && Date.parse(d.createdAt) >= since);
      const count = (s: DeliveryStatus) => recent.filter((d) => d.status === s).length;
      return { ...webhookView(w), stats: { windowDays: 30, succeeded: count("SUCCEEDED"), failed: count("FAILED"), retrying: count("RETRYING"), pending: count("PENDING") } };
    },
    { permission: "webhook:read" },
  );

  r.org.get("/webhooks/:webhookId/deliveries", (ctx) => listDeliveries(ctx, requireWebhook(ctx, ctx.params.webhookId!).id), { permission: "webhook:read" });

  r.org.patch(
    "/webhooks/:webhookId",
    (ctx) => {
      const w = requireWebhook(ctx, ctx.params.webhookId!);
      const b = ctx.body as Record<string, unknown>;
      const before = auditShape(w);
      const url = b.url !== undefined ? checkUrl(b.url) : undefined;
      const status = oneOf(b.status, "status", ["ACTIVE", "PAUSED", "DISABLED"] as const);
      const patch: Partial<WebhookRow> = {
        ...(url !== undefined ? { url, simulate: simulationFor(url) } : {}),
        ...(b.description !== undefined ? { description: typeof b.description === "string" && b.description.trim() ? b.description.trim().slice(0, 2000) : null } : {}),
        ...(b.events !== undefined ? { events: normalizeEvents(b.events) } : {}),
        ...(status !== undefined ? { status } : {}),
        ...(status === "ACTIVE" && w.status !== "ACTIVE" ? { consecutiveFailures: 0 } : {}),
        ...(b.maxAttempts !== undefined ? { maxAttempts: intIn(b.maxAttempts, "maxAttempts", 1, 20)! } : {}),
        ...(b.backoff !== undefined ? { backoff: oneOf(b.backoff, "backoff", ["FIXED", "LINEAR", "EXPONENTIAL"] as const)! } : {}),
        ...(b.backoffBaseSeconds !== undefined ? { backoffBaseSeconds: intIn(b.backoffBaseSeconds, "backoffBaseSeconds", 5, 3600)! } : {}),
        ...(b.timeoutMs !== undefined ? { timeoutMs: intIn(b.timeoutMs, "timeoutMs", 1000, 30000)! } : {}),
        ...(b.headers !== undefined ? { headers: normalizeHeaders(b.headers) } : {}),
      };
      Object.assign(w, patch, { updatedAt: nowIso() });
      logAudit(ctx, { module: "Webhooks", action: "UPDATE", entityType: "Webhook", entityId: w.id, oldValue: before, newValue: auditShape(w) });
      const verb = status && status !== before.status ? (status === "ACTIVE" ? "Activated" : status === "PAUSED" ? "Paused" : "Disabled") : "Updated";
      emit(ctx, "webhook.updated", `${verb} webhook ${w.url}`, w, { status: w.status });
      return webhookView(w);
    },
    { permission: "webhook:update" },
  );

  r.org.post(
    "/webhooks/:webhookId/rotate-secret",
    (ctx): WebhookWithSecret => {
      const w = requireWebhook(ctx, ctx.params.webhookId!);
      const before = auditShape(w);
      const { secret, prefix } = generateSecret();
      w.secretPrefix = prefix;
      w.updatedAt = nowIso();
      logAudit(ctx, { module: "Webhooks", action: "UPDATE", entityType: "Webhook", entityId: w.id, oldValue: before, newValue: auditShape(w) });
      emit(ctx, "webhook.secret_rotated", `Rotated the signing secret of webhook ${w.url}`, w);
      return { webhook: webhookView(w), secret };
    },
    { permission: "webhook:update" },
  );

  r.org.post(
    "/webhooks/:webhookId/test",
    (ctx) => {
      const w = requireWebhook(ctx, ctx.params.webhookId!);
      const custom = ctx.body?.data && typeof ctx.body.data === "object" && !Array.isArray(ctx.body.data) ? (ctx.body.data as Record<string, unknown>) : {};
      const envelope: WebhookEnvelope = {
        id: uid("evt", 16),
        type: "webhook.test",
        createdAt: nowIso(),
        organizationId: ctx.organizationId,
        actor: { type: ctx.actor.type, id: ctx.actor.user?.id ?? null, label: ctx.actor.label },
        data: { ...custom, webhookId: w.id, url: w.url, message: "This is a test event sent from WaiveNexa AI." },
      };
      const d = newDelivery(w, envelope);
      attempt(ctx.db, w, d, { manual: true });
      deliveries(ctx.db).unshift(d);
      logActivity(ctx, { category: "API", action: "webhook.test", description: `Sent a test webhook to ${w.url}`, target: { type: "webhook", id: w.id }, metadata: { status: d.status } });
      return deliveryDetail(ctx.db, w, d);
    },
    { permission: "webhook:update" },
  );

  r.org.delete(
    "/webhooks/:webhookId",
    (ctx) => {
      const w = requireWebhook(ctx, ctx.params.webhookId!);
      const rows = webhooks(ctx.db);
      rows.splice(rows.indexOf(w), 1);
      // Deliveries go with their endpoint (cascade), like the database.
      const dels = deliveries(ctx.db);
      for (let i = dels.length - 1; i >= 0; i--) if (dels[i]!.webhookId === w.id) dels.splice(i, 1);
      logAudit(ctx, { module: "Webhooks", action: "DELETE", entityType: "Webhook", entityId: w.id, oldValue: auditShape(w) });
      emit(ctx, "webhook.deleted", `Removed webhook ${w.url}`, w);
      return { success: true };
    },
    { permission: "webhook:delete" },
  );
}

/* ── seed ───────────────────────────────────────────────────────────────── */

const PEOPLE = [
  { id: "usr_kavya", email: "kavya.pillai@waivenexa.ai", name: "Kavya Pillai" },
  { id: "usr_liam", email: "liam.oconnor@waivenexa.ai", name: "Liam O'Connor" },
  { id: "usr_olivia", email: "olivia.chen@waivenexa.ai", name: "Olivia Chen" },
  { id: "usr_farhan", email: "farhan.ali@waivenexa.ai", name: "Farhan Ali" },
  { id: "usr_divya", email: "divya.menon@waivenexa.ai", name: "Divya Menon" },
];

/** Plausible `data` for a seeded event. */
function sampleData(type: string, rand: ReturnType<typeof prng>): Record<string, unknown> {
  const p = rand.pick(PEOPLE);
  if (type.startsWith("user.")) return { userId: p.id, email: p.email, name: p.name, ...(type === "user.invited" ? { roleName: "Employee" } : {}) };
  if (type.startsWith("billing.invoice") || type === "billing.payment_failed") {
    const n = rand.int(1040, 1099);
    return { invoiceId: `inv_${n}`, number: `WN-2026-${n}`, amount: rand.pick([49900, 129900, 249900]), currency: "INR", status: type === "billing.payment_failed" ? "past_due" : "paid" };
  }
  if (type === "billing.subscription_updated") return { planKey: "business", planName: "Business", interval: "year", seats: 25 };
  if (type.startsWith("team.")) return { id: rand.pick(["team_platform", "team_ai", "team_support"]), name: rand.pick(["Platform", "AI & Voice", "Support"]) };
  if (type.startsWith("apikey.")) return { id: "key_crm_sync", name: "CRM sync (HubSpot)", prefix: "wnk_Hq7Lm2Xa" };
  if (type.startsWith("security.")) return type === "security.ip_blocked" ? { cidr: "185.220.101.34" } : { section: "authentication" };
  if (type.startsWith("file.")) return { id: `fil_${rand.int(1000, 9999)}`, name: rand.pick(["Q3-board-deck.pdf", "call-recording-1182.mp3", "pricing-2027.xlsx"]), size: rand.int(20_000, 9_000_000) };
  if (type.startsWith("integration.")) return { provider: "slack", providerName: "Slack", status: "CONNECTED" };
  return { message: "Sample event" };
}

function seed(db: MockDb) {
  const rand = prng(7331);
  const rows = webhooks(db);
  const dels = deliveries(db);
  data.endpoints.forEach((e, i) => {
    const prefix = "whsec_" + Array.from({ length: 6 }, () => "abcdefghijkmnpqrstuvwxyz23456789"[rand.int(0, 31)]).join("");
    const w: WebhookRow = {
      id: e.id,
      organizationId: DEMO_ORG_ID,
      url: e.url,
      description: e.description,
      events: e.events,
      status: e.status as WebhookStatus,
      secretPrefix: prefix,
      maxAttempts: e.maxAttempts,
      backoff: e.backoff as WebhookBackoff,
      backoffBaseSeconds: e.backoffBaseSeconds,
      timeoutMs: e.timeoutMs,
      headers: e.headers as Record<string, string>,
      consecutiveFailures: 0,
      lastDeliveryAt: null,
      lastSuccessAt: null,
      createdById: e.createdBy,
      createdAt: daysAgo(e.createdDaysAgo, i),
      updatedAt: daysAgo(Math.min(e.createdDaysAgo, 6 + i * 3)),
      simulate: e.simulate as WebhookRow["simulate"],
    };
    rows.push(w);

    // Delivery history: newest last so health counters end up reflecting the latest attempts.
    const subscribedTo = w.events.includes("*") ? data.events.map((x) => x.type).filter((t) => !t.startsWith("webhook.test")) : w.events;
    const count = w.status === "PAUSED" ? 8 : w.status === "DISABLED" ? 10 : w.events.includes("*") ? 60 : 24;
    const span = w.status === "DISABLED" ? [40, 22] : w.status === "PAUSED" ? [30, 9] : [14, 0];
    const history: WebhookDeliveryRow[] = [];
    for (let j = 0; j < count; j++) {
      const ageMinutes = Math.round((span[0]! - ((span[0]! - span[1]!) * j) / count) * 1440 - rand.int(0, 600));
      const type = rand.pick(subscribedTo);
      const createdAt = minutesAgo(Math.max(ageMinutes, 2));
      const envelope: WebhookEnvelope = {
        id: `evt_seed_${i}_${j}`,
        type,
        createdAt,
        organizationId: DEMO_ORG_ID,
        actor: { type: "user", id: "usr_priya", label: "admin@waivenexa.ai" },
        data: sampleData(type, rand),
      };
      const d = newDelivery(w, envelope, createdAt);
      d.id = `whd_seed_${i}_${j}`;
      // Simulate the whole retry chain for historical deliveries.
      const live = { ...w, status: "ACTIVE" as WebhookStatus };
      do {
        attempt(db, live, d, { manual: false, random: rand.next });
        if (d.status === "RETRYING") d.updatedAt = d.nextAttemptAt!;
      } while (d.status === "RETRYING" && Date.parse(d.updatedAt) < Date.now() - 60_000);
      if (d.status === "RETRYING") d.updatedAt = minutesAgo(1);
      Object.assign(w, { consecutiveFailures: live.consecutiveFailures, lastDeliveryAt: live.lastDeliveryAt, lastSuccessAt: live.lastSuccessAt });
      history.push(d);
    }
    dels.push(...history);
  });
  dels.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

const mockModule: MockModule = { name: "webhooks", seed, routes };

export { mockModule as module };
