/**
 * Mock Voice Platform: knowledge sources (`/organizations/:orgId/voice/knowledge…`).
 *
 * A source's `agentIds` and an agent's `knowledge.sourceIds` describe the same link; every write
 * here (and in agents.ts) keeps both sides in sync. Syncing and retrieval are simulated.
 */
import { KNOWLEDGE_TYPES } from "@/modules/voice-platform/shared/constants";
import type { KnowledgeSourceType, VoiceKnowledgeSource } from "@/modules/voice-platform/shared/types";
import { KNOWLEDGE_TYPE_SPECS, SECRET_CONFIG_KEY, knowledgeItemLabel, type KnowledgeSearchResponse } from "@/modules/voice-platform/knowledge/constants";
import { badRequest, daysAgo, matchesSearch, notFound, nowIso, paginate, qs, uid } from "../../http";
import type { MockModule, OrgContext, Router } from "../../router";
import { logActivity, logAudit } from "../../core/logs";
import { DEMO_ORG_ID } from "../../core/seed";
import type { MockDb } from "../../core/tables";
import data from "../../data/voice/knowledge.json";
import { ofOrg, voiceTables, type VoiceKnowledgeRow } from "./tables";

const MODULE = "Voice Knowledge";

/* ------------------------------------------------------------------ helpers */

/** Stable 32-bit hash for deterministic simulations. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Required / optional trimmed text with a length limit (400 VALIDATION_FAILED otherwise). */
export function textField(value: unknown, field: string, opts: { required?: boolean; min?: number; max: number; label?: string }): string {
  const label = opts.label ?? field;
  if (value === undefined || value === null) {
    if (opts.required) throw badRequest(`${label} is required.`, "VALIDATION_FAILED", { [field]: ["Required"] });
    return "";
  }
  if (typeof value !== "string") throw badRequest(`${label} must be text.`, "VALIDATION_FAILED", { [field]: ["Must be text"] });
  const s = value.trim();
  if (opts.required && s.length < (opts.min ?? 1)) throw badRequest(opts.min && opts.min > 1 ? `${label} must be at least ${opts.min} characters.` : `${label} is required.`, "VALIDATION_FAILED", { [field]: ["Required"] });
  if (s.length > opts.max) throw badRequest(`${label} must be at most ${opts.max} characters.`, "VALIDATION_FAILED", { [field]: [`Max ${opts.max} characters`] });
  return s;
}

export const isHttpUrl = (s: string) => /^https?:\/\/[^\s/$.?#][^\s]*$/i.test(s);
const listOf = (s: string | undefined) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

export const knowledgeView = (row: VoiceKnowledgeRow): VoiceKnowledgeSource => {
  const { organizationId: _org, ...rest } = row;
  void _org;
  return rest;
};

export function requireKnowledge(ctx: OrgContext, id: string): VoiceKnowledgeRow {
  const row = voiceTables.knowledge(ctx.db).find((k) => k.id === id && k.organizationId === ctx.organizationId);
  if (!row) throw notFound("Knowledge source", "KNOWLEDGE_NOT_FOUND");
  return row;
}

/** Validates ids of the organization's knowledge sources (400 when one does not exist). */
export function assertKnowledgeIds(db: MockDb, organizationId: string, ids: unknown, field = "sourceIds"): string[] {
  if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string")) throw badRequest("Knowledge sources must be a list of ids.", "VALIDATION_FAILED", { [field]: ["Invalid list"] });
  const known = new Set(ofOrg(voiceTables.knowledge(db), organizationId).map((k) => k.id));
  const unknown = (ids as string[]).filter((id) => !known.has(id));
  if (unknown.length) throw badRequest(`Unknown knowledge source: ${unknown.join(", ")}.`, "KNOWLEDGE_NOT_FOUND", { [field]: ["Unknown knowledge source"] });
  return [...new Set(ids as string[])];
}

/** An agent's knowledge changed: mirror it on every source's `agentIds`. */
export function syncAgentKnowledge(db: MockDb, organizationId: string, agentId: string, sourceIds: string[]) {
  for (const k of ofOrg(voiceTables.knowledge(db), organizationId)) {
    const has = k.agentIds.includes(agentId);
    const want = sourceIds.includes(k.id);
    if (want && !has) k.agentIds = [...k.agentIds, agentId];
    if (!want && has) k.agentIds = k.agentIds.filter((a) => a !== agentId);
  }
}

/** A source's agents changed: mirror it on every agent's `knowledge.sourceIds`. */
function setSourceAgents(db: MockDb, source: VoiceKnowledgeRow, agentIds: string[]) {
  for (const a of ofOrg(voiceTables.agents(db), source.organizationId)) {
    const has = a.knowledge.sourceIds.includes(source.id);
    const want = agentIds.includes(a.id);
    if (want && !has) a.knowledge = { ...a.knowledge, sourceIds: [...a.knowledge.sourceIds, source.id] };
    if (!want && has) a.knowledge = { ...a.knowledge, sourceIds: a.knowledge.sourceIds.filter((s) => s !== source.id) };
  }
  source.agentIds = agentIds;
}

/** Type-specific configuration: required fields, URL checks and no secrets. */
function validateConfig(type: KnowledgeSourceType, raw: unknown): Record<string, string> {
  if (raw !== undefined && (typeof raw !== "object" || raw === null || Array.isArray(raw))) throw badRequest("Configuration must be an object.", "VALIDATION_FAILED", { config: ["Invalid"] });
  const input = (raw ?? {}) as Record<string, unknown>;
  const config: Record<string, string> = {};
  for (const [k, v] of Object.entries(input)) {
    if (SECRET_CONFIG_KEY.test(k)) throw badRequest("Don't store credentials in a knowledge source: an admin configures them in the integration.", "SECRETS_NOT_ALLOWED", { [`config.${k}`]: ["Secrets are not allowed"] });
    if (v === undefined || v === null || v === "") continue;
    if (typeof v !== "string" && typeof v !== "number" && typeof v !== "boolean") throw badRequest(`Invalid value for ${k}.`, "VALIDATION_FAILED", { [`config.${k}`]: ["Invalid value"] });
    const s = String(v).trim();
    if (s.length > 1000) throw badRequest(`${k} is too long.`, "VALIDATION_FAILED", { [`config.${k}`]: ["Max 1000 characters"] });
    if (s) config[k] = s;
  }
  for (const f of KNOWLEDGE_TYPE_SPECS[type].fields) {
    const v = config[f.key];
    if (f.required && !v) throw badRequest(`${f.label} is required.`, "VALIDATION_FAILED", { [`config.${f.key}`]: ["Required"] });
    if (v && f.kind === "url" && !isHttpUrl(v)) throw badRequest(`${f.label} must be a valid http(s) URL.`, "VALIDATION_FAILED", { [`config.${f.key}`]: ["Invalid URL"] });
  }
  return config;
}

/** Simulated item count after indexing a source. */
function indexedCount(type: KnowledgeSourceType, config: Record<string, string>, seed: string): number {
  const h = hashString(seed);
  switch (type) {
    case "knowledge_base":
      return 40 + (h % 160);
    case "document":
      return Math.max(1, listOf(config.documents).length);
    case "faq":
      return 20 + (h % 80);
    case "policy":
      return listOf(config.documents).length || 4 + (h % 12);
    case "database":
      return Math.max(1, listOf(config.tables).length);
    case "api":
      return listOf(config.endpoints).length || 1 + (h % 8);
    case "workflow":
      return 5 + (h % 10);
    case "rag":
      return 1000 + (h % 20000);
  }
}

/* --------------------------------------------------------------- retrieval */

type Topic = [title: string, snippet: string];
const SEED_TOPICS = new Map<string, Topic[]>(data.sources.map((s) => [s.id, s.topics as Topic[]]));

function genericTopics(row: VoiceKnowledgeRow): Topic[] {
  const n = row.name;
  const items = listOf(row.config.documents ?? row.config.tables ?? row.config.endpoints);
  if (items.length) return items.map((it) => [it, `${it} — indexed from ${n}.`]);
  const by: Record<KnowledgeSourceType, Topic[]> = {
    knowledge_base: [[`${n}: Getting started`, "Set up your account, invite your team and connect your first channel."], [`${n}: Billing`, "Plans, invoices, payment methods and refunds."], [`${n}: Troubleshooting`, "Common problems and how to fix them step by step."]],
    document: [[`${n}: Overview`, "Summary of the document set and its key sections."]],
    faq: [[`${n}: Opening hours`, "We are open Monday to Friday, 9 am to 6 pm."], [`${n}: Contact`, "Reach us by phone, email or WhatsApp."], [`${n}: Pricing`, "See the plans page for current prices."]],
    policy: [[`${n}: Refunds`, "Refunds are available within 30 days of purchase."], [`${n}: Privacy`, "Personal data is processed according to the privacy notice."]],
    database: [[`${n}: records`, "Rows matched by caller phone number."]],
    api: [[`${n}: lookup`, "Looks up a record by id or phone number."]],
    workflow: [[`${n}: rules`, "Business rules used to route and schedule."]],
    rag: [[`${n}: passage`, "Most similar passages from the vector collection."]],
  };
  return by[row.type];
}

const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2);

/** Simulated retrieval: ranks the source's passages by token overlap with the query (deterministic). */
export function searchSource(row: VoiceKnowledgeRow, q: string, limit = 5): KnowledgeSearchResponse {
  const query = q.trim();
  const qTokens = tokens(query);
  const topics = SEED_TOPICS.get(row.id) ?? genericTopics(row);
  const results = topics
    .map(([title, snippet]) => {
      const words = new Set(tokens(`${title} ${snippet}`));
      const hits = qTokens.filter((t) => words.has(t) || [...words].some((w) => w.startsWith(t) || t.startsWith(w))).length;
      const overlap = qTokens.length ? hits / qTokens.length : 0;
      const jitter = (hashString(`${query}|${title}`) % 1000) / 1000;
      const score = Math.min(0.99, 0.42 + overlap * 0.5 + jitter * 0.07);
      return { title, snippet, score: Math.round(score * 100) / 100, source: row.name };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
  const latencyMs = 38 + (hashString(query + row.id) % 140) + (row.type === "rag" ? 60 : row.type === "api" || row.type === "database" ? 90 : 0);
  return { query, results, latencyMs };
}

/* ------------------------------------------------------------------- seed */

function seed(db: MockDb) {
  const rows = voiceTables.knowledge(db);
  for (const s of data.sources) {
    const createdAt = daysAgo(s.createdDaysAgo);
    const type = s.type as KnowledgeSourceType;
    rows.push({
      id: s.id,
      organizationId: DEMO_ORG_ID,
      name: s.name,
      type,
      description: s.description,
      status: s.status as VoiceKnowledgeRow["status"],
      itemCount: s.itemCount,
      itemLabel: knowledgeItemLabel(type, s.itemCount),
      lastSyncedAt: daysAgo(0, s.syncedHoursAgo),
      agentIds: [...s.agentIds],
      config: Object.fromEntries(Object.entries(s.config).filter(([, v]) => typeof v === "string")) as Record<string, string>,
      createdAt,
      updatedAt: daysAgo(0, s.syncedHoursAgo),
    });
  }
}

/* ----------------------------------------------------------------- routes */

const KNOWLEDGE_TYPE_VALUES = KNOWLEDGE_TYPES.map((t) => t.value);
const auditRow = (k: VoiceKnowledgeRow) => ({ id: k.id, name: k.name, type: k.type, description: k.description, config: k.config, agentIds: k.agentIds });

function routes(r: Router) {
  r.org.get(
    "/voice/knowledge",
    (ctx) => {
      const type = qs.str(ctx.query, "type");
      const status = qs.str(ctx.query, "status");
      const search = qs.str(ctx.query, "search");
      const agentId = qs.str(ctx.query, "agentId");
      const rows = ofOrg(voiceTables.knowledge(ctx.db), ctx.organizationId)
        .filter((k) => !type || k.type === type)
        .filter((k) => !status || k.status === status)
        .filter((k) => !agentId || k.agentIds.includes(agentId))
        .filter((k) => matchesSearch(search, k.name, k.description, k.type))
        .map(knowledgeView);
      return paginate(rows, ctx.query, {
        sorters: { name: (k) => k.name.toLowerCase(), updatedAt: (k) => k.updatedAt, itemCount: (k) => k.itemCount, type: (k) => k.type },
        defaultSort: "name",
      });
    },
    { permission: "voice:read" },
  );

  r.org.get("/voice/knowledge/:id", (ctx) => knowledgeView(requireKnowledge(ctx, ctx.params.id!)), { permission: "voice:read" });

  r.org.get(
    "/voice/knowledge/:id/search",
    (ctx): KnowledgeSearchResponse => {
      const row = requireKnowledge(ctx, ctx.params.id!);
      const q = textField(qs.str(ctx.query, "q"), "q", { required: true, max: 300, label: "Query" });
      if (row.status === "ERROR") throw badRequest(`${row.name} is not reachable. Sync it again before searching.`, "KNOWLEDGE_UNAVAILABLE");
      return searchSource(row, q, qs.int(ctx.query, "limit", 5));
    },
    { permission: "voice:read" },
  );

  r.org.post(
    "/voice/knowledge",
    (ctx) => {
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const name = textField(body.name, "name", { required: true, min: 2, max: 80, label: "Name" });
      const type = body.type as KnowledgeSourceType;
      if (!KNOWLEDGE_TYPE_VALUES.includes(type)) throw badRequest("Choose a source type.", "VALIDATION_FAILED", { type: ["Required"] });
      const description = textField(body.description, "description", { max: 500, label: "Description" });
      const config = validateConfig(type, body.config);
      const id = uid("vks");
      const now = nowIso();
      const count = indexedCount(type, config, `${id}|${name}`);
      const row: VoiceKnowledgeRow = {
        id,
        organizationId: ctx.organizationId,
        name,
        type,
        description,
        status: "SYNCED",
        itemCount: count,
        itemLabel: knowledgeItemLabel(type, count),
        lastSyncedAt: now,
        agentIds: [],
        config,
        createdAt: now,
        updatedAt: now,
      };
      voiceTables.knowledge(ctx.db).unshift(row);
      if (body.agentIds !== undefined) setSourceAgents(ctx.db, row, assertAgentIds(ctx, body.agentIds));
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceKnowledgeSource", entityId: row.id, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.knowledge.created", description: `added knowledge source "${row.name}"`, target: { type: "voice_knowledge", id: row.id } });
      return knowledgeView(row);
    },
    { permission: "voice:create" },
  );

  r.org.patch(
    "/voice/knowledge/:id",
    (ctx) => {
      const row = requireKnowledge(ctx, ctx.params.id!);
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const before = auditRow(row);
      if (body.name !== undefined) row.name = textField(body.name, "name", { required: true, min: 2, max: 80, label: "Name" });
      if (body.description !== undefined) row.description = textField(body.description, "description", { max: 500, label: "Description" });
      if (body.config !== undefined) {
        row.config = validateConfig(row.type, body.config);
        row.status = "PENDING";
      }
      if (body.agentIds !== undefined) setSourceAgents(ctx.db, row, assertAgentIds(ctx, body.agentIds));
      row.updatedAt = nowIso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceKnowledgeSource", entityId: row.id, oldValue: before, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.knowledge.updated", description: `updated knowledge source "${row.name}"`, target: { type: "voice_knowledge", id: row.id } });
      return knowledgeView(row);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/knowledge/:id/sync",
    (ctx) => {
      const row = requireKnowledge(ctx, ctx.params.id!);
      const now = nowIso();
      const h = hashString(`${row.id}|${row.lastSyncedAt ?? ""}|${row.itemCount}`);
      const delta = row.itemCount >= 1000 ? (h % 120) - 20 : row.type === "database" || row.type === "api" || row.type === "document" ? 0 : (h % 5) - 1;
      const count = Math.max(row.type === "rag" || row.type === "faq" || row.type === "knowledge_base" ? 1 : row.itemCount, row.itemCount + delta);
      row.itemCount = count;
      row.itemLabel = knowledgeItemLabel(row.type, count);
      row.status = "SYNCED";
      row.lastSyncedAt = now;
      row.updatedAt = now;
      if (row.config.lastError) {
        const { lastError: _e, ...rest } = row.config;
        void _e;
        row.config = rest;
      }
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.knowledge.synced", description: `synced knowledge source "${row.name}"`, target: { type: "voice_knowledge", id: row.id }, metadata: { itemCount: count } });
      return knowledgeView(row);
    },
    { permission: "voice:create" },
  );

  r.org.put(
    "/voice/knowledge/:id/agents",
    (ctx) => {
      const row = requireKnowledge(ctx, ctx.params.id!);
      const before = auditRow(row);
      setSourceAgents(ctx.db, row, assertAgentIds(ctx, (ctx.body as Record<string, unknown>)?.agentIds));
      row.updatedAt = nowIso();
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceKnowledgeSource", entityId: row.id, oldValue: before, newValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.knowledge.agents_changed", description: `changed the agents using "${row.name}"`, target: { type: "voice_knowledge", id: row.id }, metadata: { count: row.agentIds.length } });
      return knowledgeView(row);
    },
    { permission: "voice:create" },
  );

  r.org.delete(
    "/voice/knowledge/:id",
    (ctx) => {
      const row = requireKnowledge(ctx, ctx.params.id!);
      setSourceAgents(ctx.db, row, []);
      const all = voiceTables.knowledge(ctx.db);
      all.splice(all.indexOf(row), 1);
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "VoiceKnowledgeSource", entityId: row.id, oldValue: auditRow(row) });
      logActivity(ctx, { category: "ORGANIZATION", action: "voice.knowledge.deleted", description: `deleted knowledge source "${row.name}"`, target: { type: "voice_knowledge", id: row.id } });
      return { success: true };
    },
    { permission: "voice:delete" },
  );
}

/** Validates ids of the organization's voice agents. */
export function assertAgentIds(ctx: OrgContext, ids: unknown, field = "agentIds"): string[] {
  if (!Array.isArray(ids) || ids.some((x) => typeof x !== "string")) throw badRequest("Agents must be a list of ids.", "VALIDATION_FAILED", { [field]: ["Invalid list"] });
  const known = new Set(ofOrg(voiceTables.agents(ctx.db), ctx.organizationId).map((a) => a.id));
  const unknown = (ids as string[]).filter((id) => !known.has(id));
  if (unknown.length) throw badRequest(`Unknown voice agent: ${unknown.join(", ")}.`, "AGENT_NOT_FOUND", { [field]: ["Unknown agent"] });
  return [...new Set(ids as string[])];
}


export const module: MockModule = { name: "voice-knowledge", seed, routes };
