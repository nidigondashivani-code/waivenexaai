import type { Base, Chunk, Collection, Document, Hit, Settings, Version } from "@/features/knowledge-platform/models/types";
import { table, type MockDb } from "../core/tables";
import { DEMO_ORG_ID } from "../core/seed";
import voiceSeed from "../data/voice/knowledge.json";
import { badRequest, notFound, nowIso, qs, uid } from "../http";
import type { MockModule, OrgContext } from "../router";
import { logAudit } from "../core/logs";
import { assertCanManage, sectorFor, sectorIds, seesEverySector } from "../core/sector";

type Tenant<T> = T & { organizationId: string };
type Revision = Version & { text: string; chunks: Chunk[] };
type DocumentRow = Omit<Document, "versions"> & { createdAt: string; versions: Revision[] };
type CollectionRow = Collection & { ownerId: string };
interface Usage { organizationId: string; query: string; consumer: string; retrieval: boolean; latencyMs: number; hits: Hit[] }
type Audit = Tenant<{ id: string; resourceId: string; action: string; actorId: string; createdAt: string }>;

const read = { permission: "knowledge:read" };
const manage = { permission: ["knowledge:read", "knowledge:manage"] };
const defaults: Settings = { embeddingModel: "", chunkSize: 1200, chunkOverlap: 150, detectLanguage: true, enableOcr: false, indexingDelay: 0, retentionDays: 90,
  versionRetentionDays: 0 };
const bases = (ctx: OrgContext) => table<Tenant<Base>>(ctx.db, "knowledgeBases");
const collections = (ctx: OrgContext) => table<Tenant<CollectionRow>>(ctx.db, "knowledgeCollections");
const documents = (ctx: OrgContext) => table<Tenant<DocumentRow>>(ctx.db, "knowledgeDocuments");
const settingsRows = (ctx: OrgContext) => table<Tenant<Settings>>(ctx.db, "knowledgeSettings");
const activity = (ctx: OrgContext) => table<Usage>(ctx.db, "knowledgeUsage");
const events = (ctx: OrgContext) => table<Audit>(ctx.db, "knowledgeEvents");
const settings = (ctx: OrgContext) => ({ ...defaults, ...settingsRows(ctx).find((row) => row.organizationId === ctx.organizationId) });

/** Bring the existing Voice demo passages into the shared index exactly once. */
export function seedKnowledgeDemo(db: MockDb) {
  if (db.knowledgeDemoSeeded) return false;
  const ownerId = db.memberships.find((member) => member.organizationId === DEMO_ORG_ID && member.role === "OWNER")?.userId;
  if (!ownerId) return false;
  db.knowledgeDemoSeeded = true;
  const organizationId = DEMO_ORG_ID;
  const baseId = "kb_demo_resources";
  table<Tenant<Base>>(db, "knowledgeBases").push({
    id: baseId, organizationId, name: "Demo resources", description: "Sample help articles and FAQs",
    language: "en", visibility: "ORGANIZATION", ownerId, departmentId: null, tags: [], archivedAt: null,
  });
  for (const source of voiceSeed.sources) {
    const collectionId = `kc_${source.id}`;
    table<Tenant<CollectionRow>>(db, "knowledgeCollections").push({
      id: collectionId, organizationId, baseId, ownerId, name: source.name, visibility: "ORGANIZATION",
      teamId: null, departmentId: null,
    });
    for (const [index, [title, snippet]] of source.topics.entries()) {
      if (!title || !snippet) continue;
      const id = `kd_${source.id}_${index}`;
      const text = `${title}\n\n${snippet}`;
      const createdAt = db.seededAt;
      table<Tenant<DocumentRow>>(db, "knowledgeDocuments").push({
        id, organizationId, baseId, collectionId, title, language: "en", sourceUrl: null, metadata: {},
        tags: [`voice-source:${source.id}`], kind: "document", currentRevision: 1, createdAt,
        versions: [{ id: `kv_${id}`, revision: 1, status: "INDEXED", text, createdAt, bytes: new TextEncoder().encode(text).length,
          chunks: [{ id: `chunk_${id}`, ordinal: 0, startOffset: 0, endOffset: text.length, text }] }],
      });
    }
  }
  return true;
}

function audit(ctx: OrgContext, resourceId: string, action: string) {
  const [subject = "", verb = ""] = action.split(".");
  logAudit(ctx, {
    module: "Knowledge", entityId: resourceId,
    entityType: subject.startsWith("base") ? "KnowledgeBase" : subject.startsWith("collection") ? "KnowledgeCollection" : "KnowledgeDocument",
    action: verb === "created" ? "CREATE" : verb === "deleted" ? "DELETE" : "UPDATE",
    newValue: verb === "deleted" ? null : { id: resourceId, event: action },
  });
  events(ctx).push({ organizationId: ctx.organizationId, id: uid("ka"), resourceId, action, actorId: ctx.user.id, createdAt: nowIso() });
}

function visible(ctx: OrgContext, row: Tenant<Base | CollectionRow>) {
  if (row.organizationId !== ctx.organizationId) return false;
  if (seesEverySector(ctx)) return true;
  if (row.ownerId === ctx.user.id || ["ORGANIZATION", "PUBLIC"].includes(row.visibility)) return true;
  if (row.visibility === "DEPARTMENT" && row.departmentId && sectorIds(ctx).includes(row.departmentId)) return true;
  return row.visibility === "TEAM" && "teamId" in row && ctx.db.teamMembers.some((member) => member.teamId === row.teamId && member.userId === ctx.user.id);
}

function visibleBases(ctx: OrgContext, archived = false) {
  return bases(ctx).filter((row) => visible(ctx, row) && (archived || !row.archivedAt));
}

function visibleCollections(ctx: OrgContext) {
  const baseIds = new Set(visibleBases(ctx).map((row) => row.id));
  return collections(ctx).filter((row) => baseIds.has(row.baseId) && visible(ctx, row));
}

function visibleDocuments(ctx: OrgContext) {
  const baseIds = new Set(visibleBases(ctx).map((row) => row.id));
  const collectionIds = new Set(visibleCollections(ctx).map((row) => row.id));
  return documents(ctx).filter((row) => row.organizationId === ctx.organizationId && baseIds.has(row.baseId) &&
    (!row.collectionId || collectionIds.has(row.collectionId)));
}

/** Changing a base or anything in it: its owner, its department's people, or an organization owner. */
function writable<T extends Base>(ctx: OrgContext, base: T): T {
  assertCanManage(ctx, { departmentId: base.departmentId, createdById: base.ownerId }, "knowledge base");
  return base;
}

/** A base with its document count, for the voice sources built on it. */
export function demoBase(ctx: OrgContext, id: string) {
  const base = visibleBases(ctx, true).find((row) => row.id === id);
  return base && { id, name: base.name, archived: !!base.archivedAt, documents: documents(ctx).filter((row) => row.baseId === id).length };
}

function find<T extends { id: string }>(rows: T[], id: string | undefined, label: string) {
  const match = rows.find((row) => row.id === id);
  if (!match) throw notFound(label);
  return match;
}

function text(value: unknown, label: string, max = 160) {
  if (typeof value !== "string" || !value.trim() || value.length > max) throw badRequest(`${label} must contain 1–${max} characters.`);
  return value.trim();
}

function page<T extends { id: string }>(ctx: OrgContext, rows: T[]) {
  const after = qs.str(ctx.query, "after");
  const items = rows.filter((row) => !after || row.id > after).sort((a, b) => a.id.localeCompare(b.id)).slice(0, 51);
  return { next: items.length > 50 ? items[49]!.id : null, items: items.slice(0, 50) };
}

function setVisibility(ctx: OrgContext, previous: Base | CollectionRow | undefined, collection: boolean) {
  const visibility = ctx.body.visibility ?? previous?.visibility ?? "ORGANIZATION";
  if (!["ORGANIZATION", "PUBLIC", "PRIVATE", "DEPARTMENT", ...(collection ? ["TEAM"] : [])].includes(visibility)) throw badRequest("Choose a supported visibility.");
  const departmentId = (ctx.body.departmentId ?? previous?.departmentId) || null;
  const teamId = (ctx.body.teamId ?? (previous && "teamId" in previous ? previous.teamId : null)) || null;
  if ((visibility === "DEPARTMENT" || departmentId) &&
      !ctx.db.departments.some((row) => row.id === departmentId && row.organizationId === ctx.organizationId)) throw badRequest("Select an organization department.");
  if ((visibility === "TEAM" || teamId) &&
      !ctx.db.teams.some((row) => row.id === teamId && row.organizationId === ctx.organizationId)) throw badRequest("Select an organization team.");
  return { visibility, departmentId, teamId };
}

function saveBase(ctx: OrgContext) {
  const previous = ctx.params.id ? writable(ctx, find(visibleBases(ctx, true), ctx.params.id, "Knowledge base")) : undefined;
  // People who work in a department create knowledge for it.
  if (!previous) ctx.body.departmentId = sectorFor(ctx, ctx.body.departmentId);
  if (!previous && !seesEverySector(ctx)) ctx.body.visibility ??= "DEPARTMENT";
  const ownerId = ctx.body.ownerId || previous?.ownerId || ctx.user.id;
  if (!ctx.db.memberships.some((row) => row.organizationId === ctx.organizationId && row.userId === ownerId && row.status === "ACTIVE")) throw badRequest("Select an active organization member.");
  const { visibility, departmentId } = setVisibility(ctx, previous, false);
  const data: Tenant<Base> = {
    organizationId: ctx.organizationId, id: previous?.id ?? uid("kb"),
    name: text(ctx.body.name ?? previous?.name, "Name"), description: String(ctx.body.description ?? previous?.description ?? ""),
    language: ctx.body.language || previous?.language || "und", tags: ctx.body.tags ?? previous?.tags ?? [],
    ownerId, departmentId, visibility, archivedAt: ctx.body.archived === undefined ? previous?.archivedAt ?? null : ctx.body.archived ? nowIso() : null,
  };
  if (previous) Object.assign(previous, data);
  else bases(ctx).push(data);
  audit(ctx, data.id, previous ? "base.updated" : "base.created");
  return data;
}

function saveCollection(ctx: OrgContext) {
  const previous = ctx.params.id ? find(visibleCollections(ctx), ctx.params.id, "Collection") : undefined;
  const base = writable(ctx, find(visibleBases(ctx), previous?.baseId ?? ctx.body.baseId, "Knowledge base"));
  const data: Tenant<CollectionRow> = {
    organizationId: ctx.organizationId, id: previous?.id ?? uid("kc"), baseId: base.id, ownerId: previous?.ownerId ?? ctx.user.id,
    name: text(ctx.body.name ?? previous?.name, "Name"), ...setVisibility(ctx, previous, true),
  };
  if (previous) Object.assign(previous, data);
  else collections(ctx).push(data);
  audit(ctx, data.id, previous ? "collection.updated" : "collection.created");
  return data;
}

function version(ctx: OrgContext, content: string, revision: number): Revision {
  const { chunkSize, chunkOverlap } = settings(ctx);
  const chunks: Chunk[] = [];
  for (let startOffset = 0; startOffset < content.length;) {
    const endOffset = Math.min(content.length, startOffset + chunkSize);
    chunks.push({ id: uid("chunk"), ordinal: chunks.length, text: content.slice(startOffset, endOffset), startOffset, endOffset });
    if (endOffset === content.length) break;
    startOffset = endOffset - chunkOverlap;
  }
  return { id: uid("kv"), status: "INDEXED", revision, text: content, chunks, actorId: ctx.user.id,
    createdAt: nowIso(), bytes: new TextEncoder().encode(content).length };
}

function saveDocument(ctx: OrgContext, input = ctx.body, documentId = ctx.params.id) {
  const old = documentId ? find(visibleDocuments(ctx), documentId, "Document") : undefined;
  const base = writable(ctx, find(visibleBases(ctx), old?.baseId ?? input.baseId, "Knowledge base"));
  const collectionId = input.collectionId === undefined ? old?.collectionId ?? null : input.collectionId || null;
  if (collectionId) find(visibleCollections(ctx).filter((row) => row.baseId === base.id), collectionId, "Collection");
  const kind = old?.kind ?? input.kind ?? "document";
  const faq = kind === "faq" ? {
    question: text(input.question ?? old?.faq?.question, "Question", 1000),
    answer: text(input.answer ?? old?.faq?.answer, "Answer", 50_000), category: input.category || old?.faq?.category || "General",
  } : undefined;
  const content = faq ? JSON.stringify(faq) : input.text === undefined && old ? undefined : text(input.text, "Document text", 500_000);
  const currentRevision = (old?.currentRevision ?? 0) + (content === undefined ? 0 : 1);
  let sourceUrl = old?.sourceUrl ?? null;
  if (input.sourceUrl !== undefined) {
    try {
      const parsed = input.sourceUrl ? new URL(input.sourceUrl) : null;
      if (parsed && (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password)) throw new Error();
      sourceUrl = parsed?.href ?? null;
    } catch {
      throw badRequest("Enter a valid HTTP or HTTPS source URL.");
    }
  }
  const row: Tenant<DocumentRow> = {
    organizationId: ctx.organizationId, id: old?.id ?? uid("kd"), title: faq?.question ?? text(input.title ?? old?.title, "Title", 240),
    kind, baseId: base.id, collectionId, faq, currentRevision, language: input.language || old?.language || base.language,
    sourceUrl, tags: input.tags ?? old?.tags ?? [], metadata: input.metadata ?? old?.metadata ?? {},
    createdAt: old?.createdAt ?? nowIso(), versions: [...(old?.versions ?? [])],
  };
  if (content !== undefined) row.versions.unshift(version(ctx, content, currentRevision));
  if (old) Object.assign(old, row);
  else documents(ctx).push(row);
  audit(ctx, row.id, old ? "document.updated" : "document.created");
  return summary(row);
}

function summary(row: DocumentRow) {
  const { versions, ...data } = row;
  return { ...data, versions: versions.slice(0, 1).map(versionSummary) };
}

function versionSummary({ text: _text, chunks: _chunks, ...rest }: Revision) {
  return rest;
}

export function retrieveDemoKnowledge(ctx: OrgContext, retrieval: boolean, input = ctx.body) {
  ctx.require("knowledge:read");
  const started = performance.now();
  const query = text(input.query, "Query", 1000);
  if (input.mode === "semantic") throw badRequest("Semantic search requires an embedding provider in the Foundation API.");
  const tokens = new Set(query.toLowerCase().match(/[\p{L}\p{N}]+/gu));
  const topK = Number(input.topK ?? 8);
  if (!Number.isInteger(topK) || topK < 1 || topK > 50) throw badRequest("Top K must be between 1 and 50.");
  const hits = visibleDocuments(ctx).filter((row) =>
    (!input.baseId || row.baseId === input.baseId) && (!input.collectionId || row.collectionId === input.collectionId) &&
    (!input.language || row.language === input.language) && (!input.tag || row.tags.includes(input.tag)),
  ).flatMap((row): Hit[] => row.versions[0]!.chunks.map(({ id, ...chunk }) => {
    const words = new Set(chunk.text.toLowerCase().match(/[\p{L}\p{N}]+/gu));
    const score = [...tokens].filter((token) => words.has(token)).length / (tokens.size || 1);
    return { ...chunk, score, chunkId: id, title: row.title, documentId: row.id, collectionId: row.collectionId,
      sourceUrl: row.sourceUrl, revision: row.currentRevision };
  })).filter((hit) => hit.score > 0).sort((a, b) => b.score - a.score).slice(0, topK);
  const latencyMs = Math.round(performance.now() - started);
  const consumer = typeof input.consumer === "string" ? input.consumer.slice(0, 80) : "dashboard";
  activity(ctx).push({ organizationId: ctx.organizationId, query, consumer, retrieval, latencyMs, hits });
  return { hits, effectiveMode: "keyword", latencyMs };
}

function top(values: string[]) {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10);
}

const mockModule: MockModule = {
  name: "knowledge",
  seed: seedKnowledgeDemo,
  routes({ org }) {
    org.get("/knowledge/bases", (ctx) => page(ctx, visibleBases(ctx, true)), read);
    org.post("/knowledge/bases", saveBase, manage);
    org.patch("/knowledge/bases/:id", saveBase, manage);
    org.delete("/knowledge/bases/:id", (ctx) => {
      const row = writable(ctx, find(visibleBases(ctx, true), ctx.params.id, "Knowledge base"));
      ctx.db.knowledgeBases = bases(ctx).filter((item) => item.id !== row.id);
      ctx.db.knowledgeCollections = collections(ctx).filter((item) => item.baseId !== row.id);
      ctx.db.knowledgeDocuments = documents(ctx).filter((item) => item.baseId !== row.id);
      audit(ctx, row.id, "bases.deleted");
      return { deleted: true };
    }, manage);
    org.get("/knowledge/collections", (ctx) => page(ctx, visibleCollections(ctx)), read);
    org.post("/knowledge/collections", saveCollection, manage);
    org.patch("/knowledge/collections/:id", saveCollection, manage);
    org.delete("/knowledge/collections/:id", (ctx) => {
      const row = find(visibleCollections(ctx), ctx.params.id, "Collection");
      writable(ctx, find(visibleBases(ctx), row.baseId, "Knowledge base"));
      ctx.db.knowledgeCollections = collections(ctx).filter((item) => item.id !== row.id);
      ctx.db.knowledgeDocuments = documents(ctx).filter((item) => item.collectionId !== row.id);
      audit(ctx, row.id, "collections.deleted");
      return { deleted: true };
    }, manage);
    org.get("/knowledge/documents", (ctx) => page(ctx, visibleDocuments(ctx).filter((row) =>
      qs.str(ctx.query, "kind") !== "faq" || row.kind === "faq").map(summary)), read);
    org.post("/knowledge/documents", (ctx) => saveDocument(ctx), manage);
    org.patch("/knowledge/documents/:id", (ctx) => saveDocument(ctx), manage);
    org.delete("/knowledge/documents/:id", (ctx) => {
      const row = find(visibleDocuments(ctx), ctx.params.id, "Document");
      writable(ctx, find(visibleBases(ctx), row.baseId, "Knowledge base"));
      ctx.db.knowledgeDocuments = documents(ctx).filter((item) => item.id !== row.id);
      audit(ctx, row.id, "documents.deleted");
      return { deleted: true };
    }, manage);
    org.get("/knowledge/documents/:id", (ctx) => {
      const row = find(visibleDocuments(ctx), ctx.params.id, "Document");
      const revision = row.versions.find((item) => item.revision === qs.int(ctx.query, "revision", row.currentRevision));
      if (!revision) throw notFound("Revision");
      const chunks = revision.chunks.filter((chunk) => chunk.ordinal > qs.int(ctx.query, "afterChunk", -1)).slice(0, 51);
      return { document: summary(row), version: { ...revision, chunks: chunks.slice(0, 50) }, versions: row.versions.map(versionSummary),
        nextChunk: chunks.length > 50 ? chunks[49]!.ordinal : null };
    }, read);
    org.get("/knowledge/documents/:id/audit", (ctx) => {
      const row = find(visibleDocuments(ctx), ctx.params.id, "Document");
      return events(ctx).filter((event) => event.organizationId === ctx.organizationId && event.resourceId === row.id).reverse();
    }, read);
    org.post("/knowledge/documents/:id/revisions/:revision/:action", (ctx) => {
      const row = find(visibleDocuments(ctx), ctx.params.id, "Document");
      writable(ctx, find(visibleBases(ctx), row.baseId, "Knowledge base"));
      const original = row.versions.find((item) => item.revision === Number(ctx.params.revision));
      if (!original) throw notFound("Revision");
      if (ctx.params.action === "rollback") {
        row.currentRevision++;
        row.versions.unshift(version(ctx, original.text, row.currentRevision));
        if (row.kind === "faq") { row.faq = JSON.parse(original.text); row.title = row.faq!.question; }
      } else if (ctx.params.action === "retry") {
        original.chunks = version(ctx, original.text, original.revision).chunks;
      } else throw badRequest("Unknown revision action.");
      audit(ctx, row.id, `document.${ctx.params.action}`);
      return { accepted: true };
    }, manage);
    org.post("/knowledge/upload", async (ctx) => {
      const file = ctx.file;
      if (!file || !/\.(txt|csv|md|markdown|srt|vtt)$/i.test(file.name)) throw badRequest("Demo uploads support TXT, CSV, Markdown, SRT and VTT. Other formats require the extraction service.");
      if (file.size > 500_000) throw badRequest("Demo uploads are limited to 500 KB.");
      return saveDocument(ctx, { ...ctx.body, title: ctx.body.title || file.name, text: await file.text(),
        ...(typeof ctx.body.tags === "string" ? { tags: ctx.body.tags.split(",").map((tag: string) => tag.trim()).filter(Boolean) } : {}),
        metadata: { filename: file.name, originalBytes: file.size } }, ctx.body.documentId || undefined);
    }, manage);
    org.post("/knowledge/crawl", () => { throw badRequest("Website imports require a configured crawler in the Foundation API."); }, manage);
    org.post("/knowledge/search", (ctx) => retrieveDemoKnowledge(ctx, false), read);
    org.post("/knowledge/retrieve", (ctx) => retrieveDemoKnowledge(ctx, true), read);
    org.get("/knowledge/models", () => [], read);
    org.get("/knowledge/settings", settings, read);
    org.put("/knowledge/settings", (ctx) => {
      const current = settings(ctx);
      const chunkSize = ctx.body.chunkSize ?? current.chunkSize;
      const chunkOverlap = ctx.body.chunkOverlap ?? current.chunkOverlap;
      if (!Number.isInteger(chunkSize) || chunkSize < 250 || chunkSize > 10_000 ||
        !Number.isInteger(chunkOverlap) || chunkOverlap < 0 || chunkOverlap > chunkSize - 25 || ctx.body.embeddingModel) {
        throw badRequest("Choose a supported chunk size, overlap and embedding model.");
      }
      const row = { ...current, ...ctx.body, chunkSize, chunkOverlap, organizationId: ctx.organizationId };
      ctx.db.knowledgeSettings = [...settingsRows(ctx).filter((item) => item.organizationId !== ctx.organizationId), row];
      return row;
    }, manage);
    org.get("/knowledge/dashboard", (ctx) => {
      const docs = visibleDocuments(ctx);
      const revisions = docs.flatMap((row) => row.versions);
      return { bases: visibleBases(ctx).length, indexedDocuments: docs.length, queue: [],
        storageBytes: revisions.reduce((total, row) => total + row.bytes, 0),
        latest: docs.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8),
        languages: top(docs.map((row) => row.language)).map(([language, _count]) => ({ language, _count })),
        versions: [{ status: "INDEXED", _count: revisions.length }],
      };
    }, read);
    org.get("/knowledge/analytics", (ctx) => {
      const rows = activity(ctx).filter((row) => row.organizationId === ctx.organizationId);
      const search = rows.filter((row) => !row.retrieval);
      const retrieval = rows.filter((row) => row.retrieval);
      const hits = search.flatMap((row) => row.hits);
      return {
        searches: search.length, failedSearches: search.filter((row) => !row.hits.length).length,
        retrievals: retrieval.length, failedRetrievals: retrieval.filter((row) => !row.hits.length).length,
        latencyMs: retrieval.length ? retrieval.reduce((sum, row) => sum + row.latencyMs, 0) / retrieval.length : null,
        topics: top(search.map((row) => row.query)).map(([query, _count]) => ({ query, _count })),
        usage: top(retrieval.map((row) => row.consumer)).map(([consumer, _count]) => ({ consumer, _count })),
        documents: top(hits.map((hit) => hit.documentId)).flatMap(([id, count]) => {
          const row = visibleDocuments(ctx).find((item) => item.id === id);
          return row ? [{ id, count, title: row.title }] : [];
        }),
        collections: top(hits.flatMap((hit) => hit.collectionId ?? [])).flatMap(([id, count]) => {
          const row = visibleCollections(ctx).find((item) => item.id === id);
          return row ? [{ id, count, name: row.name }] : [];
        }),
      };
    }, { permission: ["knowledge:read", "knowledge:analytics"] });
  },
};

export { mockModule as module };
