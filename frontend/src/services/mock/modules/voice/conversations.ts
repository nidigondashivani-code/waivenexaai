/**
 * Mock Voice Platform: conversations and recordings (`/organizations/:orgId/voice/conversations…`,
 * `/voice/recordings…`). Rows are seeded and created by the Call Engine (calls.ts); this module
 * lists them, serves transcripts and deletes recordings.
 */
import type { VoiceConversation, VoiceConversationDetail, VoiceRecording } from "@/features/voice-platform/shared/models/types";
import type { RecordingsSummary } from "@/features/voice-platform/recordings/models/types";
import { badRequest, file, matchesSearch, notFound, paginate, qs } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logAudit } from "@/services/mock/core/logs";
import type { MockDb } from "@/services/mock/core/tables";
import { advanceCalls, agentInfo, callTable, orgTimeZone, zoned } from "./calls";
import { platformSettings } from "./shared";
import { ofManagedAgent } from "./sectors";
import { voiceTables, type VoiceConversationRow, type VoiceRecordingRow } from "./tables";

const MODULE = "Voice Studio";

const agentRef = (db: MockDb, organizationId: string, id: string | null) => {
  if (!id) return null;
  return { id, name: agentInfo(db, organizationId, id)?.name ?? "Deleted agent" };
};

export function conversationView(db: MockDb, c: VoiceConversationRow): VoiceConversation {
  return {
    id: c.id,
    callId: c.callId,
    agent: agentRef(db, c.organizationId, c.agentId),
    customer: c.customer,
    channel: c.channel,
    status: c.status,
    startedAt: c.startedAt,
    endedAt: c.endedAt,
    durationSec: c.status === "ACTIVE" ? Math.max(c.durationSec, Math.round((Date.now() - Date.parse(c.startedAt)) / 1000)) : c.durationSec,
    language: c.language,
    sentiment: c.sentiment,
    intents: c.intents,
    entities: c.entities,
    summary: c.summary,
    avgResponseMs: c.avgResponseMs,
    escalated: c.escalated,
    escalationReason: c.escalationReason,
    turnCount: c.turnCount,
  };
}

export function conversationDetail(db: MockDb, c: VoiceConversationRow): VoiceConversationDetail {
  return { ...conversationView(db, c), turns: c.turns, decisions: c.decisions, sentimentTimeline: c.sentimentTimeline, recordingId: c.recordingId };
}

export function recordingView(db: MockDb, r: VoiceRecordingRow): VoiceRecording {
  const { organizationId: _o, agentId, ...rest } = r;
  return { ...rest, agent: agentRef(db, r.organizationId, agentId) };
}

const dayIn = (iso: string, tz: string, from?: string, to?: string) => {
  if (!from && !to) return true;
  const d = zoned(Date.parse(iso), tz).date;
  return (!from || d >= from) && (!to || d <= to);
};

function requireConversation(ctx: OrgContext, id: string) {
  const c = voiceTables.conversations(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!c || !ofManagedAgent(ctx)(c)) throw notFound("Conversation", "CONVERSATION_NOT_FOUND");
  return c;
}

function requireRecording(ctx: OrgContext, id: string) {
  const r = voiceTables.recordings(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!r || !ofManagedAgent(ctx)(r)) throw notFound("Recording", "RECORDING_NOT_FOUND");
  return r;
}

const mmss = (ms: number) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

/** Plain-text transcript of a conversation. */
export function transcriptText(db: MockDb, conv: VoiceConversationRow, rec?: VoiceRecordingRow): string {
  const agent = agentInfo(db, conv.organizationId, conv.agentId)?.name ?? "Agent";
  const lines = [
    `Transcript · ${conv.id}`,
    `Customer: ${conv.customer.name}${conv.customer.phone ? ` (${conv.customer.phone})` : ""}`,
    `Agent: ${agent} (AI) · Channel: ${conv.channel} · Language: ${conv.language}`,
    `Started: ${conv.startedAt} · Duration: ${conv.durationSec}s`,
    ...(rec?.redacted ? ["Personal data in this transcript is redacted according to the organization's recording policy."] : []),
    `Summary: ${conv.summary}`,
    "",
    ...conv.turns.map((t) => `[${mmss(t.atMs)}] ${t.speaker === "agent" ? `${agent} (AI)` : t.speaker === "customer" ? conv.customer.name : "System"}: ${rec?.redacted ? redact(t.text) : t.text}`),
    "",
    "Telephony is simulated in this environment (no carrier connected).",
  ];
  return lines.join("\n");
}

/** Light PII redaction: emails and long digit runs. */
const redact = (text: string) => text.replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, "[email]").replace(/\+?\d[\d\s-]{6,}\d/g, "[number]");

function routes(r: Router) {
  r.org.get(
    "/voice/conversations",
    (ctx) => {
      const { db, organizationId, query } = ctx;
      advanceCalls(db, organizationId);
      const tz = orgTimeZone(db, organizationId);
      const agentId = qs.str(query, "agentId");
      const sentiment = qs.str(query, "sentiment");
      const status = qs.list(query, "status");
      const escalated = qs.bool(query, "escalated");
      const channel = qs.str(query, "channel");
      const from = qs.str(query, "from");
      const to = qs.str(query, "to");
      if (from && to && from > to) throw badRequest("The start date must be before the end date.", "INVALID_DATE_RANGE");
      const search = qs.str(query, "search");
      const rows = voiceTables
        .conversations(db)
        .filter((c) => c.organizationId === organizationId)
        .filter(ofManagedAgent(ctx))
        .filter((c) => !agentId || c.agentId === agentId)
        .filter((c) => !sentiment || c.sentiment.overall === sentiment)
        .filter((c) => !status.length || status.includes(c.status))
        .filter((c) => escalated === undefined || c.escalated === escalated)
        .filter((c) => !channel || c.channel === channel)
        .filter((c) => dayIn(c.startedAt, tz, from, to))
        .filter((c) => matchesSearch(search, c.customer.name, c.customer.phone, c.summary, c.id, ...c.intents.map((i) => i.name), agentInfo(db, organizationId, c.agentId)?.name));
      const q = qs.str(query, "sort") ? query : { ...query, sort: "startedAt", order: "desc" };
      const page = paginate(rows, q, {
        sorters: { startedAt: (c) => c.startedAt, durationSec: (c) => c.durationSec, sentiment: (c) => c.sentiment.score, avgResponseMs: (c) => c.avgResponseMs },
        defaultSort: "startedAt",
      });
      return { ...page, items: page.items.map((c) => conversationView(db, c)) };
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/conversations/:id",
    (ctx) => {
      advanceCalls(ctx.db, ctx.organizationId);
      return conversationDetail(ctx.db, requireConversation(ctx, ctx.params.id!));
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/conversations/:id/transcript",
    (ctx) => {
      const conv = requireConversation(ctx, ctx.params.id!);
      return file(`transcript-${conv.id}.txt`, transcriptText(ctx.db, conv), "text/plain");
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/recordings",
    (ctx) => {
      const { db, organizationId, query } = ctx;
      advanceCalls(db, organizationId);
      const tz = orgTimeZone(db, organizationId);
      const agentId = qs.str(query, "agentId");
      const from = qs.str(query, "from");
      const to = qs.str(query, "to");
      if (from && to && from > to) throw badRequest("The start date must be before the end date.", "INVALID_DATE_RANGE");
      const search = qs.str(query, "search");
      const rows = voiceTables
        .recordings(db)
        .filter((x) => x.organizationId === organizationId)
        .filter(ofManagedAgent(ctx))
        .filter((x) => !agentId || x.agentId === agentId)
        .filter((x) => dayIn(x.createdAt, tz, from, to))
        .filter((x) => matchesSearch(search, x.customer.name, x.customer.phone, x.id, agentInfo(db, organizationId, x.agentId)?.name));
      const q = qs.str(query, "sort") ? query : { ...query, sort: "createdAt", order: "desc" };
      const page = paginate(rows, q, { sorters: { createdAt: (x) => x.createdAt, durationSec: (x) => x.durationSec, sizeBytes: (x) => x.sizeBytes }, defaultSort: "createdAt" });
      return { ...page, items: page.items.map((x) => recordingView(db, x)) };
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/recordings/summary",
    (ctx): RecordingsSummary => {
      const rows = voiceTables.recordings(ctx.db).filter((x) => x.organizationId === ctx.organizationId).filter(ofManagedAgent(ctx));
      const s = platformSettings(ctx.db, ctx.organizationId).recording;
      return {
        count: rows.length,
        bytes: rows.reduce((t, x) => t + x.sizeBytes, 0),
        minutes: Math.round(rows.reduce((t, x) => t + x.durationSec, 0) / 60),
        retentionDays: s.retentionDays,
        redactPii: s.redactPii,
        recordingEnabled: s.enabled,
        format: s.format,
      };
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/recordings/:id",
    (ctx) => recordingView(ctx.db, requireRecording(ctx, ctx.params.id!)),
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/recordings/:id/transcript",
    (ctx) => {
      const rec = requireRecording(ctx, ctx.params.id!);
      const conv = rec.conversationId ? voiceTables.conversations(ctx.db).find((c) => c.id === rec.conversationId) : undefined;
      if (!conv) throw notFound("Transcript", "TRANSCRIPT_NOT_FOUND");
      return file(`transcript-${rec.id}.txt`, transcriptText(ctx.db, conv, rec), "text/plain");
    },
    { permission: "voice:read" },
  );

  r.org.delete(
    "/voice/recordings/:id",
    (ctx) => {
      const rec = requireRecording(ctx, ctx.params.id!);
      const { db } = ctx;
      (db as Record<string, unknown>).voiceRecordings = voiceTables.recordings(db).filter((x) => x.id !== rec.id);
      for (const c of callTable(db)) if (c.recordingId === rec.id) c.recordingId = null;
      for (const c of voiceTables.conversations(db)) if (c.recordingId === rec.id) c.recordingId = null;
      logAudit(ctx, { module: MODULE, action: "DELETE", entityType: "VoiceRecording", entityId: rec.id, oldValue: { id: rec.id, callId: rec.callId, customer: rec.customer.name, durationSec: rec.durationSec, sizeBytes: rec.sizeBytes } });
      return { success: true };
    },
    { permission: "voice:delete" },
  );
}

const mockModule: MockModule = { name: "voice-conversations", routes };

export { mockModule as module };
