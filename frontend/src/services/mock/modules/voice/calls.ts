/**
 * Mock Voice Platform: Call Engine (`/organizations/:orgId/voice/calls…`).
 *
 * Telephony is SIMULATED (no carrier is connected): calls advance through
 * SCHEDULED → QUEUED → RINGING → IN_PROGRESS → COMPLETED as wall-clock time passes (see
 * `advanceCalls`, run before every read). A call that completes gets a generated conversation,
 * a recording (when recording is on) and provider usage, exactly like a real call would.
 *
 * Also seeds ~90 days of call history for the demo organization, the conversation subset of the
 * last two weeks (with turns), recordings and per-day provider usage aggregates, and the call
 * engine configuration (routing rules, business hours, voicemail, retry, queue, recording).
 */
import type {
  AgentStatus,
  AgentTemplate,
  CallEngineConfig,
  CallRoutingRule,
  CallStatus,
  ConversationTurn,
  AiDecision,
  DeploymentChannel,
  Sentiment,
  VoiceCall,
} from "@/features/voice-platform/shared/models/types";
import type {
  CallTimelineEvent,
  LiveCallBoard,
  SimulateInboundResult,
  VoiceCallDetail,
} from "@/features/voice-platform/call-engine/models/types";
import scripts from "@/services/mock/data/voice/conversation-scripts.json";
import { badRequest, conflict, notFound, paginate, prng, qs, uid, matchesSearch } from "@/services/mock/http";
import type { MockModule, OrgContext, Router } from "@/services/mock/router";
import { logAudit } from "@/services/mock/core/logs";
import { DEMO_ORG_ID } from "@/services/mock/core/seed";
import type { MockDb } from "@/services/mock/core/tables";
import { VOICE_SEED } from "./ids";
import { platformSettings, recordVoiceUsage } from "./shared";
import { ofManagedAgent } from "./sectors";
import { ofOrg, voiceSingletons, voiceTables, type VoiceCallRow, type VoiceConversationRow, type VoiceRecordingRow, type VoiceUsageRow } from "./tables";

const MODULE = "Voice Studio";
const MIN = 60_000;
const DAY = 86_400_000;

/* ================================================================== row extensions */

/** Simulation plan of a live call (not part of the API shape). */
interface SimPlan {
  /** Seconds in the queue before ringing. */
  waitSec: number;
  ringSec: number;
  /** Planned talk time once answered. */
  talkSec: number;
  scenario: string | null;
  intent: string | null;
  /** Outbound: nobody answers. */
  miss?: boolean;
}

/** Stored call row: the API row plus simulation details (stripped by the view). */
export interface CallRow extends VoiceCallRow {
  sim?: SimPlan;
  ringingAt?: string | null;
  /** Escalated to a human / supervisor. */
  esc?: boolean;
  intent?: string | null;
}

/** Usage rows may be per-day aggregates: `requests` is how many provider requests the row stands for. */
export interface UsageRow extends VoiceUsageRow {
  requests?: number;
}

export const callTable = (db: MockDb) => voiceTables.calls(db) as CallRow[];
export const usageTable = (db: MockDb) => voiceTables.usage(db) as UsageRow[];

/* ================================================================== time zones */

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const fmtCache = new Map<string, Intl.DateTimeFormat>();

export function validTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Calendar parts of an instant in a time zone. */
export function zoned(ms: number, tz: string): { date: string; hour: number; minute: number; weekday: number } {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: validTimeZone(tz) ? tz : "UTC", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short" });
    fmtCache.set(tz, f);
  }
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(ms))) o[p.type] = p.value;
  return { date: `${o.year}-${o.month}-${o.day}`, hour: Number(o.hour) % 24, minute: Number(o.minute), weekday: WEEKDAYS.indexOf(o.weekday ?? "Sun") };
}

/** The last `n` calendar days (oldest first) ending today, in `tz`, shifted back by `offsetDays`. */
export function lastDays(n: number, tz: string, now = Date.now(), offsetDays = 0): string[] {
  const out: string[] = [];
  for (let i = n - 1 + offsetDays; i >= offsetDays; i--) {
    const key = zoned(now - i * DAY, tz).date;
    if (out[out.length - 1] !== key) out.push(key);
  }
  return out;
}

/** When a call "happened": answered, else queued, else created (scheduled calls use scheduledAt). */
export const callAt = (c: VoiceCallRow) => c.startedAt ?? c.queuedAt ?? c.scheduledAt ?? c.createdAt;

export const orgTimeZone = (db: MockDb, organizationId: string) => callEngineConfig(db, organizationId).businessHours.timezone;

/* ================================================================== agents */

export interface AgentInfo {
  id: string;
  name: string;
  template: AgentTemplate;
  status: AgentStatus;
  language: string;
  gender: "female" | "male";
}

/** Seed roster, used when the agents table has no row (and for seed planning). */
const ROSTER: Record<string, AgentInfo> = {
  [VOICE_SEED.agents.maya]: { id: VOICE_SEED.agents.maya, name: "Maya", template: "receptionist", status: "PUBLISHED", language: "en-US", gender: "female" },
  [VOICE_SEED.agents.arjun]: { id: VOICE_SEED.agents.arjun, name: "Arjun", template: "sales", status: "PUBLISHED", language: "en-US", gender: "male" },
  [VOICE_SEED.agents.zara]: { id: VOICE_SEED.agents.zara, name: "Zara", template: "support", status: "PUBLISHED", language: "en-IN", gender: "female" },
  [VOICE_SEED.agents.kabir]: { id: VOICE_SEED.agents.kabir, name: "Kabir", template: "collections", status: "PAUSED", language: "en-GB", gender: "male" },
  [VOICE_SEED.agents.nisha]: { id: VOICE_SEED.agents.nisha, name: "Nisha", template: "appointments", status: "PUBLISHED", language: "hi-IN", gender: "female" },
  [VOICE_SEED.agents.ira]: { id: VOICE_SEED.agents.ira, name: "Ira", template: "healthcare", status: "TESTING", language: "en-IN", gender: "female" },
  [VOICE_SEED.agents.dev]: { id: VOICE_SEED.agents.dev, name: "Dev", template: "recruiter", status: "DRAFT", language: "en-IN", gender: "male" },
};

export function agentInfo(db: MockDb, organizationId: string, id: string | null | undefined): AgentInfo | null {
  if (!id) return null;
  const row = voiceTables.agents(db).find((a) => a.id === id && a.organizationId === organizationId);
  if (row) {
    const fallback = ROSTER[id];
    const profile = row.voiceProfileId ? voiceTables.profiles(db).find((p) => p.id === row.voiceProfileId) : undefined;
    const voice = profile ? voiceTables.voices(db).find((v) => v.id === profile.voiceId) : undefined;
    return {
      id: row.id,
      name: row.name,
      template: row.template,
      status: row.status,
      language: row.languages?.primary ?? fallback?.language ?? "en-US",
      gender: voice?.gender === "male" ? "male" : voice ? "female" : (fallback?.gender ?? "female"),
    };
  }
  return organizationId === DEMO_ORG_ID ? (ROSTER[id] ?? null) : null;
}

/** Agents of the organization (table rows, or the seed roster when the table is empty). */
function orgAgents(db: MockDb, organizationId: string): AgentInfo[] {
  const rows = ofOrg(voiceTables.agents(db), organizationId);
  if (rows.length) return rows.map((r) => agentInfo(db, organizationId, r.id)!).filter(Boolean);
  return organizationId === DEMO_ORG_ID ? Object.values(ROSTER) : [];
}

/* ================================================================== views */

export function callView(db: MockDb, c: CallRow): VoiceCall {
  const { sim: _sim, ringingAt: _r, esc: _e, intent: _i, organizationId: _o, ...rest } = c;
  const a = agentInfo(db, c.organizationId, c.agentId);
  return { ...rest, agent: c.agentId ? { id: c.agentId, name: a?.name ?? "Deleted agent" } : null };
}

const STATUS_LABEL: Record<CallStatus, string> = {
  SCHEDULED: "Scheduled",
  QUEUED: "Queued",
  RINGING: "Ringing",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  MISSED: "Missed",
  FAILED: "Failed",
  VOICEMAIL: "Voicemail",
  TRANSFERRED: "Transferred",
};

/** Timeline of a call, derived from its timestamps. */
export function callTimeline(db: MockDb, c: CallRow): CallTimelineEvent[] {
  const ev: CallTimelineEvent[] = [];
  const agent = agentInfo(db, c.organizationId, c.agentId);
  const add = (kind: CallTimelineEvent["kind"], label: string, at: string | null | undefined, detail: string | null = null) => {
    if (at) ev.push({ kind, label, at, detail });
  };
  if (c.scheduledAt) add("scheduled", "Scheduled", c.createdAt, `Dial at ${new Date(c.scheduledAt).toISOString()}`);
  if (c.attempts > 1) add("retried", `Attempt ${c.attempts}`, c.queuedAt, null);
  add("queued", c.direction === "inbound" ? "Entered the queue" : "Queued for dialing", c.queuedAt, c.direction === "inbound" ? `From ${c.from}` : `To ${c.to}`);
  const ringingAt = c.ringingAt ?? (c.startedAt ? new Date(Date.parse(c.startedAt) - 5_000).toISOString() : c.status !== "QUEUED" && c.status !== "SCHEDULED" && c.queuedAt ? new Date(Date.parse(c.queuedAt) + c.waitSec * 1000).toISOString() : null);
  if (c.status !== "QUEUED" && c.status !== "SCHEDULED") add("ringing", "Ringing", ringingAt);
  if (c.status === "VOICEMAIL") add("voicemail", "Sent to voicemail", c.startedAt ?? ringingAt, c.outcome);
  else if (c.startedAt && c.status !== "MISSED" && c.status !== "FAILED") add("answered", agent ? `Answered by ${agent.name}` : "Answered", c.startedAt);
  if (c.status === "TRANSFERRED") add("transferred", "Transferred", c.endedAt, c.transferredTo ? `To ${c.transferredTo}` : null);
  if (c.endedAt && c.status !== "TRANSFERRED") add("ended", STATUS_LABEL[c.status], c.endedAt, c.outcome);
  return ev.sort((a, b) => a.at.localeCompare(b.at));
}

export function callDetail(db: MockDb, c: CallRow): VoiceCallDetail {
  const conv = c.conversationId ? voiceTables.conversations(db).find((x) => x.id === c.conversationId) : undefined;
  return { ...callView(db, c), timeline: callTimeline(db, c), intent: c.intent ?? c.sim?.intent ?? conv?.intents[0]?.name ?? null, escalated: !!c.esc || !!conv?.escalated };
}

/* ================================================================== conversation builder */

interface ScriptTurn {
  s: "a" | "c";
  t: string;
  m?: "pos" | "neu" | "neg";
  d?: [string, string, string, number][];
}
interface Scenario {
  id: string;
  intent: string;
  intents: [string, number][];
  sentiment: Sentiment;
  escalate: boolean;
  escalationReason?: string;
  entities: [string, string][];
  summary: string;
  turns: ScriptTurn[];
}
const SCRIPTS = scripts as unknown as {
  customers: Record<string, string[]>;
  pools: Record<string, string[]>;
  templates: Record<string, Scenario[]>;
};

const TEMPLATE_SCRIPT: Record<AgentTemplate, string> = {
  receptionist: "receptionist",
  sales: "sales",
  support: "support",
  recruiter: "sales",
  interviewer: "sales",
  appointments: "appointments",
  collections: "collections",
  reminders: "collections",
  healthcare: "appointments",
  banking: "support",
  custom: "receptionist",
};

export const scenariosFor = (template: AgentTemplate): Scenario[] => SCRIPTS.templates[TEMPLATE_SCRIPT[template] ?? "receptionist"] ?? SCRIPTS.templates.receptionist!;
const scenarioById = (id: string | null | undefined) => (id ? Object.values(SCRIPTS.templates).flat().find((s) => s.id === id) : undefined);

type Rng = ReturnType<typeof prng>;

export function pickScenario(rng: Rng, template: AgentTemplate, opts: { escalate?: boolean; intent?: string | null } = {}): Scenario {
  const all = scenariosFor(template);
  if (opts.intent) {
    const byIntent = all.filter((s) => s.intent === opts.intent || s.intents.some(([n]) => n === opts.intent));
    if (byIntent.length) return rng.pick(byIntent);
  }
  const pool = opts.escalate === undefined ? all : all.filter((s) => s.escalate === opts.escalate);
  return rng.pick(pool.length ? pool : all);
}

export function customerName(rng: Rng, language: string): string {
  const list = SCRIPTS.customers[language] ?? SCRIPTS.customers[language.startsWith("en") ? "en-US" : "en-IN"]!;
  return rng.pick(list);
}

/** Deterministic number from a string (seeds per-call randomness). */
export function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const MOOD_SCORE = { pos: [0.5, 0.4], neu: [-0.1, 0.3], neg: [-0.85, 0.35] } as const;
const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

export interface BuildConversationInput {
  id: string;
  organizationId: string;
  orgName: string;
  callId: string | null;
  agent: AgentInfo;
  customer: { name: string; phone: string | null };
  channel: DeploymentChannel;
  language: string;
  startedAt: string;
  /** Target length; the conversation is at least as long as its script. */
  durationSec: number;
  scenario: Scenario;
  /** In-progress call: only the first part of the script, status ACTIVE. */
  partial?: boolean;
}

/** Builds a conversation (turns, decisions, sentiment, intents, entities, summary) from a script. */
export function buildConversation(rng: Rng, input: BuildConversationInput): VoiceConversationRow {
  const sc = input.scenario;
  const first = input.customer.name.split(" ")[0]!;
  const values: Record<string, string> = { customer: first, agent: input.agent.name, org: input.orgName };
  for (const [k, list] of Object.entries(SCRIPTS.pools)) values[k] = rng.pick(list);
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (_, k: string) => values[k] ?? `{${k}}`);

  const script = input.partial ? sc.turns.slice(0, Math.max(3, Math.ceil(sc.turns.length / 2))) : sc.turns;
  const turns: ConversationTurn[] = [];
  const decisions: AiDecision[] = [];
  const timeline: { atMs: number; score: number }[] = [];
  let cursor = 400;
  let prev: "a" | "c" | null = null;
  script.forEach((st, i) => {
    const text = fill(st.t);
    const words = text.split(/\s+/).length;
    const durationMs = Math.max(900, words * 340 + rng.int(0, 400));
    const latencyMs = st.s === "a" && prev === "c" ? rng.int(420, 1250) : null;
    cursor += st.s === "a" ? (latencyMs ?? 300) : rng.int(350, 900);
    let sentiment: Sentiment | null = null;
    if (st.s === "c") {
      const m = st.m ?? "neu";
      const [base, spread] = MOOD_SCORE[m];
      const score = round(Math.max(-1, Math.min(1, base + rng.next() * spread)));
      sentiment = m === "pos" ? "positive" : m === "neg" ? "negative" : "neutral";
      timeline.push({ atMs: cursor, score });
    }
    turns.push({ id: `t${i + 1}`, speaker: st.s === "a" ? "agent" : "customer", text, atMs: cursor, durationMs, sentiment, intent: st.s === "c" && st.d?.some((d) => d[0] === "intent") ? sc.intent : null, latencyMs });
    let at = cursor + durationMs;
    for (const [type, label, detail, ms] of st.d ?? []) {
      const dur = Math.round(ms * (0.75 + rng.next() * 0.5));
      decisions.push({ id: `d${decisions.length + 1}`, atMs: at, type: type as AiDecision["type"], label, detail: fill(detail), durationMs: dur, success: type === "transfer" || type === "escalation" ? true : !rng.chance(0.03) });
      at += dur;
    }
    cursor += durationMs;
    prev = st.s;
  });

  // Stretch the gaps so the transcript spans the call's duration.
  const natural = cursor + 500;
  const target = input.durationSec * 1000;
  if (!input.partial && target > natural * 1.1) {
    const f = (target * 0.96) / natural;
    for (const t of turns) t.atMs = Math.round(t.atMs * f);
    for (const d of decisions) d.atMs = Math.round(d.atMs * f);
    for (const p of timeline) p.atMs = Math.round(p.atMs * f);
  }
  const durationSec = input.partial ? Math.round(natural / 1000) : Math.max(input.durationSec, Math.round(natural / 1000));

  const avgScore = timeline.length ? timeline.reduce((t, p) => t + p.score, 0) / timeline.length : 0;
  const lastScores = timeline.slice(-3);
  const endScore = lastScores.length ? lastScores.reduce((t, p) => t + p.score, 0) / lastScores.length : 0;
  const score = round(avgScore * 0.4 + endScore * 0.6);
  const overall: Sentiment = score > 0.2 ? "positive" : score < -0.25 ? "negative" : "neutral";
  const latencies = turns.map((t) => t.latencyMs).filter((x): x is number => x !== null);
  const escalated = !input.partial && sc.escalate;

  return {
    id: input.id,
    organizationId: input.organizationId,
    callId: input.callId,
    agentId: input.agent.id,
    customer: input.customer,
    channel: input.channel,
    status: input.partial ? "ACTIVE" : escalated ? "ESCALATED" : "ENDED",
    startedAt: input.startedAt,
    endedAt: input.partial ? null : new Date(Date.parse(input.startedAt) + durationSec * 1000).toISOString(),
    durationSec,
    language: input.language,
    sentiment: { overall, score },
    intents: sc.intents.map(([name, c]) => ({ name, confidence: round(Math.max(0.05, Math.min(0.99, c + (rng.next() - 0.5) * 0.08))) })),
    entities: [...sc.entities.map(([type, v]) => ({ type, value: fill(v) })), ...(input.customer.phone ? [{ type: "phone", value: input.customer.phone }] : [])],
    summary: input.partial ? `Live: ${input.customer.name} is talking with ${input.agent.name} about ${sc.intent.replace(/_/g, " ")}.` : fill(sc.summary).replace(new RegExp(`\\b${first}\\b`), input.customer.name),
    avgResponseMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0,
    escalated,
    escalationReason: escalated ? (sc.escalationReason ?? "Escalated to a human") : null,
    turnCount: turns.length,
    turns,
    decisions,
    sentimentTimeline: timeline,
    recordingId: null,
  };
}

/* ================================================================== config */

export function defaultCallEngineConfig(db: MockDb, organizationId: string): CallEngineConfig {
  const published = orgAgents(db, organizationId).find((a) => a.status === "PUBLISHED");
  return {
    routing: [],
    defaultAgentId: published?.id ?? null,
    businessHours: {
      timezone: "Asia/Kolkata",
      days: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: day === 6 ? "10:00" : "09:00", close: day === 6 ? "14:00" : "18:00", closed: day === 0 })),
    },
    afterHours: "voicemail",
    forwardNumber: null,
    fallback: { agentId: null, message: "All our assistants are busy right now. Please hold, or leave a message after the tone.", humanNumber: null },
    retry: { enabled: true, maxAttempts: 3, intervalMinutes: 15, onStatuses: ["MISSED", "FAILED"] },
    voicemail: { enabled: true, greeting: "Thanks for calling. We're closed right now. Please leave your name, number and a short message and we'll call you back on the next business day.", transcribe: true, notifyEmail: null },
    recording: { enabled: true, announce: true },
    queue: { maxWaitSec: 120, holdMessage: "Thanks for holding. You're in the queue and we'll be with you shortly.", maxSize: 20 },
  };
}

export const callEngineConfig = (db: MockDb, organizationId: string) => voiceSingletons.callEngine(db, organizationId, (orgId) => defaultCallEngineConfig(db, orgId));

function demoConfig(db: MockDb): CallEngineConfig {
  const base = defaultCallEngineConfig(db, DEMO_ORG_ID);
  const a = VOICE_SEED.agents;
  const rule = (id: string, name: string, condition: string, agentId: string | null, priority: number, enabled = true): CallRoutingRule => ({ id, name, condition, agentId, priority, enabled });
  return {
    ...base,
    routing: [
      rule("vrr_vip", "VIP customers to a person", "vip", null, 1),
      rule("vrr_hindi", "Hindi speakers", "language:hi-IN", a.nisha, 2),
      rule("vrr_billing", "Billing questions", "intent:billing", a.zara, 3),
      rule("vrr_sales", "Sales enquiries", "intent:book_demo", a.arjun, 4),
      rule("vrr_spanish", "Spanish speakers", "language:es-ES", a.maya, 5, false),
    ],
    defaultAgentId: a.maya,
    fallback: { agentId: a.zara, message: "All our assistants are busy right now. Please hold and someone will be with you shortly.", humanNumber: "+91 80 4719 2200" },
    voicemail: { ...base.voicemail, notifyEmail: "support@waivenexa.ai" },
  };
}

/* ================================================================== economics */

const TTS_RATE = 0.18; // USD per 1k chars (ElevenLabs catalog default)
const STT_RATE = 0.006; // USD per minute

function providerRates(db: MockDb, organizationId: string) {
  const p = ofOrg(voiceTables.providers(db), organizationId).find((x) => x.key === "elevenlabs");
  return { tts: p?.costPer1kChars ?? TTS_RATE, stt: p?.costPerSttMinute ?? STT_RATE };
}

/** Agent speech characters, TTS requests and cost of a call of `talkSec` seconds. */
function callEconomics(rng: Rng, talkSec: number, rates = { tts: TTS_RATE, stt: STT_RATE }) {
  const agentSec = talkSec * (0.4 + rng.next() * 0.12);
  const chars = Math.round(agentSec * rng.int(12, 15));
  const requests = Math.max(1, Math.round(talkSec / 16));
  const tts = (chars / 1000) * rates.tts;
  const stt = (talkSec / 60) * rates.stt;
  return { chars, requests, agentSec: Math.round(agentSec), tts, stt, cost: Math.round((tts + stt) * 10_000) / 10_000 };
}

/* ================================================================== phone numbers */

const ORG_NUMBER = "+91 80 4719 2200";
function phoneFor(rng: Rng, language: string): string {
  const d = (n: number) => Array.from({ length: n }, () => rng.int(0, 9)).join("");
  switch (language) {
    case "en-US":
      return `+1 (${rng.pick(["415", "512", "646", "312", "206"])}) 555-${d(4)}`;
    case "es-ES":
      return `+34 6${d(2)} ${d(3)} ${d(3)}`;
    case "en-GB":
      return `+44 7700 900${d(3)}`;
    default:
      return `+91 ${rng.pick(["98", "99", "97", "88", "70"])}${d(3)} ${d(5)}`;
  }
}

/* ================================================================== seed */

interface AgentPlan {
  id: string;
  weekday: number;
  inbound: number; // share of inbound calls
  languages: [string, number][];
  talk: [number, number];
  /** Days ago before which the agent was active (paused agents stopped taking calls). */
  activeUntilDaysAgo?: number;
}

const PLANS: AgentPlan[] = [
  { id: VOICE_SEED.agents.maya, weekday: 4.2, inbound: 1, languages: [["en-US", 0.55], ["en-IN", 0.35], ["es-ES", 0.1]], talk: [70, 300] },
  { id: VOICE_SEED.agents.zara, weekday: 3.6, inbound: 0.95, languages: [["en-IN", 0.5], ["en-US", 0.4], ["hi-IN", 0.1]], talk: [120, 480] },
  { id: VOICE_SEED.agents.arjun, weekday: 2.1, inbound: 0.15, languages: [["en-US", 0.6], ["en-IN", 0.4]], talk: [150, 560] },
  { id: VOICE_SEED.agents.nisha, weekday: 1.7, inbound: 0.6, languages: [["hi-IN", 0.7], ["en-IN", 0.3]], talk: [80, 260] },
  { id: VOICE_SEED.agents.kabir, weekday: 1.3, inbound: 0.05, languages: [["en-GB", 0.5], ["en-IN", 0.5]], talk: [90, 320], activeUntilDaysAgo: 12 },
];

const OUTCOMES: Record<string, string[]> = {
  receptionist: ["Call routed", "Message taken", "Question answered", "Callback booked"],
  sales: ["Demo booked", "Follow-up scheduled", "Quote sent", "Not interested"],
  support: ["Resolved", "Resolved", "Ticket created", "Information provided"],
  collections: ["Promise to pay", "Payment made", "Payment plan agreed"],
  appointments: ["Appointment booked", "Rescheduled", "Appointment confirmed"],
};
const TRANSFER_TARGET: Record<string, string> = {
  receptionist: "Duty manager (Operations)",
  sales: "Enterprise Sales team",
  support: "Tier 2 Support",
  collections: "Finance team",
  appointments: "Clinic nurse line",
};
const FAIL_OUTCOMES = ["Call failed: carrier timeout", "Call failed: number unreachable", "Call failed: network error"];

function weighted<T>(rng: Rng, items: [T, number][]): T {
  const total = items.reduce((t, [, w]) => t + w, 0);
  let r = rng.next() * total;
  for (const [v, w] of items) if ((r -= w) <= 0) return v;
  return items[items.length - 1]![0];
}

const IST_OFFSET = 5.5 * 3_600_000;

function seedDemo(db: MockDb) {
  const orgId = DEMO_ORG_ID;
  const org = db.organizations.find((o) => o.id === orgId);
  if (!org) return;
  const rng = prng(0x5ca11);
  const now = Date.now();
  const rates = providerRates(db, orgId);
  const config = voiceSingletons.callEngine(db, orgId, () => demoConfig(db));
  const settings = platformSettings(db, orgId);
  const calls = callTable(db);
  const iso = (ms: number) => new Date(ms).toISOString();
  let seq = 0;
  const nextId = (p: string) => `${p}_s${String(++seq).padStart(4, "0")}`;
  const todayStartIst = Math.floor((now + IST_OFFSET) / DAY) * DAY - IST_OFFSET;

  const make = (plan: AgentPlan, startMs: number, direction: "inbound" | "outbound", status: CallStatus, opts: { talkSec?: number } = {}): CallRow => {
    const info = ROSTER[plan.id]!;
    const language = weighted(rng, plan.languages);
    const name = customerName(rng, language);
    const phone = phoneFor(rng, language);
    const waitSec = direction === "inbound" ? rng.int(2, 40) : rng.int(0, 3);
    const answered = status === "COMPLETED" || status === "TRANSFERRED" || status === "IN_PROGRESS";
    const talkSec = opts.talkSec ?? (answered ? rng.int(plan.talk[0], plan.talk[1]) : status === "VOICEMAIL" ? rng.int(18, 55) : 0);
    const econ = answered || status === "VOICEMAIL" ? callEconomics(rng, talkSec, rates) : null;
    const sentiment: Sentiment | null = answered ? (status === "TRANSFERRED" ? weighted<Sentiment>(rng, [["negative", 0.5], ["neutral", 0.4], ["positive", 0.1]]) : weighted<Sentiment>(rng, [["positive", 0.55], ["neutral", 0.33], ["negative", 0.12]])) : null;
    const tpl = TEMPLATE_SCRIPT[info.template];
    const queuedAt = startMs - waitSec * 1000 - 5000;
    const row: CallRow = {
      id: nextId("vcl"),
      organizationId: orgId,
      direction,
      status,
      agentId: plan.id,
      from: direction === "inbound" ? phone : ORG_NUMBER,
      to: direction === "inbound" ? ORG_NUMBER : phone,
      customer: { name, phone },
      queuedAt: iso(queuedAt),
      startedAt: status === "MISSED" || status === "FAILED" ? null : iso(startMs),
      endedAt: status === "IN_PROGRESS" ? null : iso(startMs + talkSec * 1000),
      scheduledAt: null,
      durationSec: status === "IN_PROGRESS" ? 0 : talkSec,
      waitSec,
      outcome:
        status === "COMPLETED"
          ? rng.pick(OUTCOMES[tpl]!)
          : status === "TRANSFERRED"
            ? "Transferred to a person"
            : status === "MISSED"
              ? direction === "inbound" ? "Caller hung up in queue" : "No answer"
              : status === "VOICEMAIL"
                ? direction === "inbound" ? "Voicemail left" : "Reached voicemail"
                : status === "FAILED"
                  ? rng.pick(FAIL_OUTCOMES)
                  : null,
      transferredTo: status === "TRANSFERRED" ? TRANSFER_TARGET[tpl]! : null,
      attempts: direction === "outbound" && (status === "MISSED" || status === "VOICEMAIL") ? rng.int(1, 3) : 1,
      recordingId: null,
      conversationId: null,
      sentiment,
      language,
      providerKey: "elevenlabs",
      cost: econ?.cost ?? 0,
      createdAt: iso(queuedAt - (direction === "outbound" ? rng.int(1, 120) * MIN : 0)),
    };
    if (status === "TRANSFERRED" || (status === "COMPLETED" && sentiment === "negative" && rng.chance(0.25))) row.esc = true;
    (row as CallRow & { _econ?: ReturnType<typeof callEconomics> })._econ = econ ?? undefined;
    return row;
  };

  const inboundStatus = (r: Rng): CallStatus => weighted(r, [["COMPLETED", 0.79], ["TRANSFERRED", 0.08], ["MISSED", 0.06], ["VOICEMAIL", 0.04], ["FAILED", 0.03]]);
  const outboundStatus = (r: Rng): CallStatus => weighted(r, [["COMPLETED", 0.63], ["VOICEMAIL", 0.14], ["MISSED", 0.14], ["FAILED", 0.05], ["TRANSFERRED", 0.04]]);

  // History: 89 days ago … yesterday.
  for (let d = 89; d >= 1; d--) {
    const dayStart = todayStartIst - d * DAY;
    const weekday = new Date(dayStart + IST_OFFSET).getUTCDay();
    const dayFactor = weekday === 0 ? 0.15 : weekday === 6 ? 0.45 : 1;
    const growth = 0.78 + ((89 - d) / 89) * 0.4;
    for (const plan of PLANS) {
      if (plan.activeUntilDaysAgo && d < plan.activeUntilDaysAgo) continue;
      const expected = plan.weekday * dayFactor * growth;
      const n = Math.floor(expected) + (rng.chance(expected - Math.floor(expected)) ? 1 : 0) + (rng.chance(0.2) ? 1 : 0) - (rng.chance(0.2) ? 1 : 0);
      for (let i = 0; i < Math.max(0, n); i++) {
        const direction = rng.chance(plan.inbound) ? "inbound" : "outbound";
        const afterHours = direction === "inbound" && rng.chance(0.07);
        const [h0, h1] = weekday === 6 ? [10, 13] : direction === "outbound" ? [10, 16] : [9, 17];
        const hour = afterHours ? rng.pick([7, 8, 18, 19, 20]) : rng.int(h0, h1);
        const startMs = dayStart + hour * 3_600_000 + rng.int(0, 59) * MIN + rng.int(0, 59) * 1000;
        const status = afterHours ? "VOICEMAIL" : direction === "inbound" ? inboundStatus(rng) : outboundStatus(rng);
        calls.push(make(plan, startMs, direction, status));
      }
    }
  }

  // Today: completed calls earlier, two in progress, queue, ringing and scheduled callbacks.
  const P = Object.fromEntries(PLANS.map((p) => [p.id, p])) as Record<string, AgentPlan>;
  const a = VOICE_SEED.agents;
  const todayDone: [string, number, "inbound" | "outbound", CallStatus][] = [
    [a.maya, 9, "inbound", "COMPLETED"],
    [a.zara, 26, "inbound", "COMPLETED"],
    [a.arjun, 48, "outbound", "COMPLETED"],
    [a.maya, 71, "inbound", "TRANSFERRED"],
    [a.nisha, 95, "inbound", "COMPLETED"],
    [a.zara, 122, "inbound", "COMPLETED"],
    [a.maya, 150, "inbound", "MISSED"],
    [a.zara, 184, "inbound", "COMPLETED"],
    [a.arjun, 215, "outbound", "VOICEMAIL"],
    [a.maya, 247, "inbound", "COMPLETED"],
  ];
  for (const [agentId, minsAgo, dir, status] of todayDone) {
    const talk = status === "COMPLETED" || status === "TRANSFERRED" ? Math.min(rng.int(P[agentId]!.talk[0], P[agentId]!.talk[1]), minsAgo * 60 - 60) : undefined;
    calls.push(make(P[agentId]!, now - minsAgo * MIN, dir, status, { talkSec: talk }));
  }
  const live: { agentId: string; startedMinsAgo: number; talkSec: number }[] = [
    { agentId: a.maya, startedMinsAgo: 3, talkSec: 11 * 60 },
    { agentId: a.zara, startedMinsAgo: 7, talkSec: 16 * 60 },
  ];
  for (const l of live) {
    const row = make(P[l.agentId]!, now - l.startedMinsAgo * MIN, "inbound", "IN_PROGRESS", { talkSec: l.talkSec });
    row.endedAt = null;
    row.durationSec = 0;
    row.cost = 0;
    row.sentiment = null;
    row.ringingAt = new Date(Date.parse(row.startedAt!) - 6000).toISOString();
    const scenario = pickScenario(rng, ROSTER[l.agentId]!.template, { escalate: false });
    row.sim = { waitSec: row.waitSec, ringSec: 6, talkSec: l.talkSec, scenario: scenario.id, intent: scenario.intent };
    row.intent = scenario.intent;
    calls.push(row);
  }
  const queued: { agentId: string; secsAgo: number; waitSec: number; status: "QUEUED" | "RINGING" }[] = [
    { agentId: a.maya, secsAgo: 25, waitSec: 85, status: "QUEUED" },
    { agentId: a.zara, secsAgo: 50, waitSec: 115, status: "QUEUED" },
    { agentId: a.nisha, secsAgo: 12, waitSec: 8, status: "RINGING" },
  ];
  for (const q of queued) {
    const row = make(P[q.agentId]!, now, "inbound", "QUEUED");
    const queuedAt = now - q.secsAgo * 1000;
    const scenario = pickScenario(rng, ROSTER[q.agentId]!.template);
    Object.assign(row, {
      status: q.status,
      queuedAt: new Date(queuedAt).toISOString(),
      createdAt: new Date(queuedAt).toISOString(),
      startedAt: null,
      endedAt: null,
      outcome: null,
      durationSec: 0,
      waitSec: 0,
      cost: 0,
      sentiment: null,
      ringingAt: q.status === "RINGING" ? new Date(queuedAt + q.waitSec * 1000).toISOString() : null,
      sim: { waitSec: q.waitSec, ringSec: rng.int(18, 30), talkSec: rng.int(150, 330), scenario: scenario.id, intent: scenario.intent },
    } satisfies Partial<CallRow>);
    calls.push(row);
  }
  for (const [agentId, inMins] of [[a.arjun, 95], [a.nisha, 190]] as const) {
    const row = make(P[agentId]!, now, "outbound", "SCHEDULED");
    const scheduledAt = now + inMins * MIN;
    const scenario = pickScenario(rng, ROSTER[agentId]!.template, { escalate: false });
    Object.assign(row, {
      queuedAt: null,
      startedAt: null,
      endedAt: null,
      outcome: null,
      durationSec: 0,
      waitSec: 0,
      cost: 0,
      sentiment: null,
      scheduledAt: new Date(scheduledAt).toISOString(),
      createdAt: new Date(now - rng.int(30, 240) * MIN).toISOString(),
      sim: { waitSec: 2, ringSec: 14, talkSec: rng.int(180, 420), scenario: scenario.id, intent: scenario.intent },
    } satisfies Partial<CallRow>);
    calls.push(row);
  }

  // Conversations (+ recordings) for the most recent answered calls.
  const conversations = voiceTables.conversations(db);
  const recordings = voiceTables.recordings(db);
  const cutoff = now - 14 * DAY;
  const eligible = calls
    .filter((c) => (c.status === "COMPLETED" || c.status === "TRANSFERRED" || c.status === "IN_PROGRESS") && Date.parse(callAt(c)) >= cutoff)
    .sort((x, y) => callAt(y).localeCompare(callAt(x)))
    .slice(0, 85);
  for (const c of eligible) {
    const info = ROSTER[c.agentId!]!;
    const partial = c.status === "IN_PROGRESS";
    const scenario = partial ? (scenarioById(c.sim?.scenario) ?? pickScenario(rng, info.template)) : pickScenario(rng, info.template, { escalate: c.status === "TRANSFERRED" });
    const conv = buildConversation(rng, {
      id: nextId("vcv"),
      organizationId: orgId,
      orgName: org.name,
      callId: c.id,
      agent: info,
      customer: c.customer,
      channel: "phone",
      language: c.language,
      startedAt: c.startedAt!,
      durationSec: partial ? Math.round((now - Date.parse(c.startedAt!)) / 1000) : c.durationSec,
      scenario,
      partial,
    });
    c.conversationId = conv.id;
    c.intent = scenario.intent;
    if (!partial) {
      // Keep the call consistent with its transcript.
      if (conv.durationSec > c.durationSec) {
        c.durationSec = conv.durationSec;
        c.endedAt = new Date(Date.parse(c.startedAt!) + conv.durationSec * 1000).toISOString();
      }
      c.sentiment = conv.sentiment.overall;
      c.esc = conv.escalated || undefined;
      if (config.recording.enabled) {
        const rec = recordingFor(db, orgId, c, conv, nextId("vrc"), settings.recording);
        recordings.push(rec);
        c.recordingId = rec.id;
        conv.recordingId = rec.id;
      }
    }
    conversations.push(conv);
  }
  // A few website-widget conversations (no phone call).
  for (let i = 0; i < 8; i++) {
    const info = ROSTER[i % 2 ? a.zara : a.maya]!;
    const startMs = now - rng.int(1, 13) * DAY - rng.int(0, 8) * 3_600_000;
    const language = rng.pick(["en-US", "en-IN"]);
    const conv = buildConversation(rng, {
      id: nextId("vcv"),
      organizationId: orgId,
      orgName: org.name,
      callId: null,
      agent: info,
      customer: { name: customerName(rng, language), phone: null },
      channel: "website",
      language,
      startedAt: new Date(startMs).toISOString(),
      durationSec: rng.int(60, 200),
      scenario: pickScenario(rng, info.template, { escalate: false }),
    });
    conversations.push(conv);
  }

  // Provider usage: per-day aggregates (TTS characters, STT audio, rare failures).
  const usage = usageTable(db);
  const byDay = new Map<string, { chars: number; requests: number; agentSec: number; talkSec: number; tts: number; stt: number; calls: number; at: number }>();
  for (const c of calls) {
    const econ = (c as CallRow & { _econ?: ReturnType<typeof callEconomics> })._econ;
    delete (c as CallRow & { _econ?: unknown })._econ;
    if (!econ || c.status === "IN_PROGRESS") continue;
    const at = Date.parse(callAt(c));
    const key = zoned(at, "Asia/Kolkata").date;
    const agg = byDay.get(key) ?? { chars: 0, requests: 0, agentSec: 0, talkSec: 0, tts: 0, stt: 0, calls: 0, at };
    agg.chars += econ.chars;
    agg.requests += econ.requests;
    agg.agentSec += econ.agentSec;
    agg.talkSec += c.durationSec;
    agg.tts += econ.tts;
    agg.stt += econ.stt;
    agg.calls += 1;
    agg.at = Math.max(agg.at, at);
    byDay.set(key, agg);
  }
  let u = 0;
  for (const [, agg] of [...byDay.entries()].sort(([x], [y]) => x.localeCompare(y))) {
    const at = new Date(agg.at).toISOString();
    const base = { organizationId: orgId, providerKey: "elevenlabs" as const, at, mode: "provider" as const, agentId: null };
    usage.push({ ...base, id: `vus_s${++u}`, kind: "tts", characters: agg.chars, audioSec: agg.agentSec, latencyMs: rng.int(240, 430), cost: round(agg.tts, 4), success: true, errorCode: null, requests: agg.requests });
    usage.push({ ...base, id: `vus_s${++u}`, kind: "stt", characters: 0, audioSec: agg.talkSec, latencyMs: rng.int(140, 260), cost: round(agg.stt, 4), success: true, errorCode: null, requests: agg.calls });
    const failures = Math.floor(agg.requests * 0.01) + (rng.chance((agg.requests * 0.01) % 1) ? 1 : 0);
    if (failures > 0) {
      const code = weighted(rng, [["RATE_LIMITED", 0.6], ["PROVIDER_UNAVAILABLE", 0.3], ["TIMEOUT", 0.1]]);
      usage.push({ ...base, id: `vus_s${++u}`, kind: "tts", characters: 0, audioSec: 0, latencyMs: rng.int(450, 600), cost: 0, success: false, errorCode: code, requests: failures });
    }
  }
}

/** A recording row for a finished call (≈16 kB/s mp3). */
function recordingFor(db: MockDb, organizationId: string, c: CallRow, conv: VoiceConversationRow | null, id: string, rec = platformSettings(db, organizationId).recording): VoiceRecordingRow {
  const createdAt = c.endedAt ?? new Date().toISOString();
  return {
    id,
    organizationId,
    callId: c.id,
    conversationId: conv?.id ?? null,
    agentId: c.agentId,
    customer: { name: c.customer.name, phone: c.customer.phone },
    durationSec: c.durationSec,
    sizeBytes: Math.round(c.durationSec * (rec.format === "wav" ? 32_000 : 16_000) * (0.95 + (c.durationSec % 10) / 100)),
    format: rec.format,
    channels: "stereo",
    transcriptAvailable: !!conv,
    redacted: rec.redactPii,
    createdAt,
    retentionUntil: rec.retentionDays ? new Date(Date.parse(createdAt) + rec.retentionDays * DAY).toISOString() : null,
  };
}

/* ================================================================== live progression */

/** Finishes an answered call: conversation, recording, usage. */
function completeCall(db: MockDb, c: CallRow, endMs: number, status: CallStatus = "COMPLETED", transferredTo: string | null = null) {
  const org = db.organizations.find((o) => o.id === c.organizationId);
  const info = agentInfo(db, c.organizationId, c.agentId);
  const rng = prng(hashSeed(c.id + c.attempts));
  const startMs = c.startedAt ? Date.parse(c.startedAt) : endMs;
  c.status = status;
  c.endedAt = new Date(endMs).toISOString();
  c.durationSec = Math.max(0, Math.round((endMs - startMs) / 1000));
  c.transferredTo = transferredTo ?? c.transferredTo;
  c.outcome = status === "TRANSFERRED" ? `Transferred to ${c.transferredTo ?? "a person"}` : (c.outcome ?? rng.pick(OUTCOMES[TEMPLATE_SCRIPT[info?.template ?? "receptionist"]] ?? ["Resolved"]));
  const rates = providerRates(db, c.organizationId);
  const econ = callEconomics(rng, c.durationSec, rates);
  c.cost = econ.cost;
  if (!info || !org || c.durationSec < 5) return;

  const conversations = voiceTables.conversations(db);
  const existing = c.conversationId ? conversations.find((x) => x.id === c.conversationId) : undefined;
  const scenario = scenarioById(c.sim?.scenario) ?? pickScenario(rng, info.template, { escalate: status === "TRANSFERRED", intent: c.sim?.intent ?? c.intent });
  const conv = buildConversation(rng, {
    id: existing?.id ?? uid("vcv"),
    organizationId: c.organizationId,
    orgName: org.name,
    callId: c.id,
    agent: info,
    customer: c.customer,
    channel: "phone",
    language: c.language,
    startedAt: c.startedAt ?? c.endedAt,
    durationSec: c.durationSec,
    scenario,
  });
  // Ended early (operator ended it / short call): keep the transcript within the call.
  if (conv.durationSec > c.durationSec + 2) {
    const limitMs = c.durationSec * 1000;
    conv.turns = conv.turns.filter((t, i) => i < 2 || t.atMs < limitMs);
    conv.decisions = conv.decisions.filter((d) => d.atMs < limitMs || d.atMs <= (conv.turns[conv.turns.length - 1]?.atMs ?? 0));
    conv.sentimentTimeline = conv.sentimentTimeline.filter((p) => p.atMs < limitMs);
    conv.turnCount = conv.turns.length;
    conv.durationSec = c.durationSec;
    conv.endedAt = c.endedAt;
  }
  if (status === "TRANSFERRED") {
    conv.status = "ESCALATED";
    conv.escalated = true;
    conv.escalationReason ??= `Transferred to ${c.transferredTo ?? "a person"}`;
  }
  c.sentiment = conv.sentiment.overall;
  c.intent = scenario.intent;
  c.esc = conv.escalated || undefined;
  c.conversationId = conv.id;
  if (existing) Object.assign(existing, conv);
  else conversations.unshift(conv);

  const config = callEngineConfig(db, c.organizationId);
  if (config.recording.enabled) {
    const rec = recordingFor(db, c.organizationId, c, conv, uid("vrc"));
    voiceTables.recordings(db).unshift(rec);
    c.recordingId = rec.id;
    conv.recordingId = rec.id;
  }
  const at = c.endedAt;
  const usageRow = recordVoiceUsage(db, { organizationId: c.organizationId, providerKey: c.providerKey, kind: "tts", characters: econ.chars, audioSec: econ.agentSec, latencyMs: conv.avgResponseMs || 380, success: true, errorCode: null, mode: "simulated", agentId: c.agentId, at, cost: round(econ.tts, 4) }) as UsageRow;
  usageRow.requests = econ.requests;
  const stt = recordVoiceUsage(db, { organizationId: c.organizationId, providerKey: c.providerKey, kind: "stt", characters: 0, audioSec: c.durationSec, latencyMs: 180, success: true, errorCode: null, mode: "simulated", agentId: c.agentId, at, cost: round(econ.stt, 4) }) as UsageRow;
  stt.requests = 1;
}

/** Live conversation for a call that was just answered. */
function startConversation(db: MockDb, c: CallRow) {
  const org = db.organizations.find((o) => o.id === c.organizationId);
  const info = agentInfo(db, c.organizationId, c.agentId);
  if (!org || !info || !c.startedAt) return;
  const rng = prng(hashSeed(c.id + c.attempts));
  const scenario = scenarioById(c.sim?.scenario) ?? pickScenario(rng, info.template, { intent: c.sim?.intent ?? null });
  if (c.sim) c.sim.scenario = scenario.id;
  const conv = buildConversation(rng, { id: uid("vcv"), organizationId: c.organizationId, orgName: org.name, callId: c.id, agent: info, customer: c.customer, channel: "phone", language: c.language, startedAt: c.startedAt, durationSec: 0, scenario, partial: true });
  c.conversationId = conv.id;
  c.intent = scenario.intent;
  voiceTables.conversations(db).unshift(conv);
}

/**
 * Advances simulated calls of an organization to `now`: scheduled calls start dialing, queued calls
 * ring, ringing calls are answered (or missed), and answered calls finish after their planned talk time.
 */
export function advanceCalls(db: MockDb, organizationId: string, now = Date.now()) {
  const config = callEngineConfig(db, organizationId);
  for (const c of callTable(db)) {
    if (c.organizationId !== organizationId) continue;
    if (c.status !== "SCHEDULED" && c.status !== "QUEUED" && c.status !== "RINGING" && c.status !== "IN_PROGRESS") continue;
    const plan: SimPlan = (c.sim ??= { waitSec: Math.min(config.queue.maxWaitSec, 30), ringSec: 10, talkSec: 180, scenario: null, intent: c.intent ?? null });
    for (let guard = 0; guard < 5; guard++) {
      if (c.status === "SCHEDULED") {
        if (!c.scheduledAt || Date.parse(c.scheduledAt) > now) break;
        c.status = "QUEUED";
        c.queuedAt = c.scheduledAt;
      } else if (c.status === "QUEUED") {
        const at = Date.parse(c.queuedAt!) + Math.min(plan.waitSec, config.queue.maxWaitSec) * 1000;
        if (at > now) break;
        c.status = "RINGING";
        c.ringingAt = new Date(at).toISOString();
      } else if (c.status === "RINGING") {
        const at = Date.parse(c.ringingAt ?? c.queuedAt!) + plan.ringSec * 1000;
        if (at > now) break;
        c.waitSec = Math.round((at - Date.parse(c.queuedAt!)) / 1000);
        if (plan.miss || !c.agentId) {
          c.status = c.direction === "outbound" ? "MISSED" : "MISSED";
          c.endedAt = new Date(at).toISOString();
          c.outcome = c.direction === "outbound" ? "No answer" : "Caller hung up in queue";
          break;
        }
        c.status = "IN_PROGRESS";
        c.startedAt = new Date(at).toISOString();
        startConversation(db, c);
      } else if (c.status === "IN_PROGRESS") {
        const end = Date.parse(c.startedAt!) + plan.talkSec * 1000;
        if (end > now) break;
        completeCall(db, c, end);
        delete c.sim;
        break;
      }
    }
  }
}

/* ================================================================== validation */

const PHONE_RE = /^\+?[\d\s().-]{7,22}$/;
export function validPhone(v: unknown): v is string {
  if (typeof v !== "string" || !PHONE_RE.test(v.trim())) return false;
  const digits = v.replace(/\D/g, "").length;
  return digits >= 7 && digits <= 15;
}
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutesOf = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const CONDITION_RE = /^(any|vip|language:[a-z]{2}(-[A-Z]{2})?|intent:[a-z0-9_]+|number:\+?[\d\s().-]{3,22})$/;
const ALL_STATUSES: CallStatus[] = ["SCHEDULED", "QUEUED", "RINGING", "IN_PROGRESS", "COMPLETED", "MISSED", "FAILED", "VOICEMAIL", "TRANSFERRED"];

function validateConfig(ctx: OrgContext, body: unknown): CallEngineConfig {
  const b = (body ?? {}) as Partial<CallEngineConfig>;
  const errors: Record<string, string[]> = {};
  const err = (k: string, m: string) => (errors[k] ??= []).push(m);
  const agentExists = (id: string | null | undefined) => !id || !!agentInfo(ctx.db, ctx.organizationId, id);
  const current = callEngineConfig(ctx.db, ctx.organizationId);
  const next: CallEngineConfig = structuredClone({ ...current, ...b }) as CallEngineConfig;

  if (!Array.isArray(next.routing)) err("routing", "Must be a list");
  else {
    if (next.routing.length > 50) err("routing", "At most 50 rules");
    next.routing = next.routing.map((r, i) => {
      const rule: CallRoutingRule = {
        id: typeof r?.id === "string" && r.id ? r.id : uid("vrr", 8),
        name: String(r?.name ?? "").trim(),
        condition: String(r?.condition ?? "").trim(),
        agentId: r?.agentId ? String(r.agentId) : null,
        priority: Number.isFinite(Number(r?.priority)) ? Math.round(Number(r.priority)) : i + 1,
        enabled: r?.enabled !== false,
      };
      if (!rule.name) err(`routing.${i}.name`, "Give the rule a name");
      if (!CONDITION_RE.test(rule.condition)) err(`routing.${i}.condition`, 'Use language:xx-XX, intent:name, number:+…, vip or any');
      if (!agentExists(rule.agentId)) err(`routing.${i}.agentId`, "Agent not found");
      return rule;
    });
  }
  if (!agentExists(next.defaultAgentId)) err("defaultAgentId", "Agent not found");
  const bh = next.businessHours;
  if (!bh || typeof bh.timezone !== "string" || !validTimeZone(bh.timezone)) err("businessHours.timezone", "Unknown time zone");
  if (!bh || !Array.isArray(bh.days) || bh.days.length !== 7 || new Set(bh.days.map((d) => d?.day)).size !== 7 || bh.days.some((d) => !Number.isInteger(d?.day) || d.day < 0 || d.day > 6)) {
    err("businessHours.days", "Provide all seven days (0 = Sunday … 6 = Saturday)");
  } else {
    bh.days = [...bh.days].sort((x, y) => x.day - y.day).map((d) => ({ day: d.day, open: String(d.open), close: String(d.close), closed: !!d.closed }));
    for (const d of bh.days) {
      const name = WEEKDAY_NAMES[d.day];
      if (!TIME_RE.test(d.open) || !TIME_RE.test(d.close)) err(`businessHours.days.${d.day}`, `${name}: use HH:MM times`);
      else if (!d.closed && minutesOf(d.close) <= minutesOf(d.open)) err(`businessHours.days.${d.day}`, `${name}: closing time must be after opening time`);
    }
  }
  if (!["voicemail", "ai", "forward"].includes(next.afterHours)) err("afterHours", "Choose voicemail, ai or forward");
  if (next.forwardNumber !== null && next.forwardNumber !== undefined && next.forwardNumber !== "" && !validPhone(next.forwardNumber)) err("forwardNumber", "Enter a valid phone number");
  if (next.forwardNumber === "") next.forwardNumber = null;
  if (next.afterHours === "forward" && !next.forwardNumber) err("forwardNumber", "Required when after-hours calls are forwarded");
  if (!next.fallback || typeof next.fallback !== "object") err("fallback", "Required");
  else {
    if (!agentExists(next.fallback.agentId)) err("fallback.agentId", "Agent not found");
    next.fallback.message = String(next.fallback.message ?? "").trim();
    if (next.fallback.message.length > 500) err("fallback.message", "At most 500 characters");
    if (next.fallback.humanNumber === "") next.fallback.humanNumber = null;
    if (next.fallback.humanNumber && !validPhone(next.fallback.humanNumber)) err("fallback.humanNumber", "Enter a valid phone number");
  }
  const r = next.retry;
  if (!r || !Number.isInteger(r.maxAttempts) || r.maxAttempts < 1 || r.maxAttempts > 10) err("retry.maxAttempts", "Between 1 and 10");
  if (!r || !Number.isInteger(r.intervalMinutes) || r.intervalMinutes < 1 || r.intervalMinutes > 1440) err("retry.intervalMinutes", "Between 1 and 1440 minutes");
  if (!r || !Array.isArray(r.onStatuses) || r.onStatuses.some((s) => !ALL_STATUSES.includes(s))) err("retry.onStatuses", "Unknown call status");
  const v = next.voicemail;
  if (!v || String(v.greeting ?? "").length > 1000) err("voicemail.greeting", "At most 1,000 characters");
  if (v && v.notifyEmail === "") v.notifyEmail = null;
  if (v?.notifyEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.notifyEmail)) err("voicemail.notifyEmail", "Enter a valid email");
  const q = next.queue;
  if (!q || !Number.isInteger(q.maxWaitSec) || q.maxWaitSec < 10 || q.maxWaitSec > 1800) err("queue.maxWaitSec", "Between 10 and 1800 seconds");
  if (!q || !Number.isInteger(q.maxSize) || q.maxSize < 1 || q.maxSize > 500) err("queue.maxSize", "Between 1 and 500");
  if (!q || String(q.holdMessage ?? "").length > 500) err("queue.holdMessage", "At most 500 characters");
  if (!next.recording || typeof next.recording.enabled !== "boolean") err("recording", "Required");

  if (Object.keys(errors).length) {
    const first = Object.values(errors)[0]![0]!;
    throw badRequest(`Check the call engine settings: ${first}`, "VALIDATION_FAILED", errors);
  }
  return next;
}

/* ================================================================== routing */

function isOpen(config: CallEngineConfig, now: number) {
  const tz = config.businessHours.timezone;
  const z = zoned(now, tz);
  const day = config.businessHours.days.find((d) => d.day === z.weekday);
  const mins = z.hour * 60 + z.minute;
  const open = !!day && !day.closed && mins >= minutesOf(day.open) && mins < minutesOf(day.close);
  const clock = `${String(z.hour).padStart(2, "0")}:${String(z.minute).padStart(2, "0")}`;
  return { open, label: `${WEEKDAY_NAMES[z.weekday]} ${clock} (${tz})`, hours: !day || day.closed ? "closed all day" : `${day.open}–${day.close}` };
}

function ruleMatches(rule: CallRoutingRule, call: { language: string; intent: string | null; vip: boolean; from: string; to: string }) {
  const [kind, ...rest] = rule.condition.split(":");
  const value = rest.join(":");
  switch (kind) {
    case "any":
      return true;
    case "vip":
      return call.vip;
    case "language":
      return call.language.toLowerCase() === value.toLowerCase() || (value.length === 2 && call.language.toLowerCase().startsWith(value.toLowerCase()));
    case "intent":
      return !!call.intent && call.intent.toLowerCase() === value.toLowerCase();
    case "number": {
      const digits = value.replace(/\D/g, "");
      return !!digits && (call.from.replace(/\D/g, "").endsWith(digits) || call.to.replace(/\D/g, "").endsWith(digits));
    }
    default:
      return false;
  }
}

function simulateInbound(ctx: OrgContext): SimulateInboundResult {
  const { db, organizationId } = ctx;
  const body = (ctx.body ?? {}) as Record<string, unknown>;
  advanceCalls(db, organizationId);
  const config = callEngineConfig(db, organizationId);
  const now = Date.now();
  const rng = prng(hashSeed(`${now}${Math.random()}`));
  const language = typeof body.language === "string" && /^[a-z]{2}(-[A-Z]{2})?$/.test(body.language) ? body.language : body.language ? null : "en-US";
  if (!language) throw badRequest("Use a language code such as en-US or hi-IN.", "VALIDATION_FAILED", { language: ["Invalid language code"] });
  if (body.from !== undefined && body.from !== "" && !validPhone(body.from)) throw badRequest("Enter a valid caller number.", "INVALID_PHONE", { from: ["Invalid phone number"] });
  const intent = typeof body.intent === "string" && body.intent.trim() ? body.intent.trim().toLowerCase().replace(/\s+/g, "_") : null;
  const vip = body.vip === true || body.vip === "true";
  const from = typeof body.from === "string" && body.from.trim() ? body.from.trim() : phoneFor(rng, language);
  const name = typeof body.customerName === "string" && body.customerName.trim() ? body.customerName.trim().slice(0, 80) : customerName(rng, language);
  const to = ORG_NUMBER;
  const trace: string[] = [];
  trace.push(`Incoming call from ${from} to ${to} · language ${language}${intent ? ` · intent "${intent}"` : ""}${vip ? " · VIP caller" : ""}`);

  const nowIso = new Date(now).toISOString();
  const row: CallRow = {
    id: uid("vcl"),
    organizationId,
    direction: "inbound",
    status: "QUEUED",
    agentId: null,
    from,
    to,
    customer: { name, phone: from },
    queuedAt: nowIso,
    startedAt: null,
    endedAt: null,
    scheduledAt: null,
    durationSec: 0,
    waitSec: 0,
    outcome: null,
    transferredTo: null,
    attempts: 1,
    recordingId: null,
    conversationId: null,
    sentiment: null,
    language,
    providerKey: "elevenlabs",
    cost: 0,
    createdAt: nowIso,
    intent,
  };
  let routedTo: SimulateInboundResult["routedTo"] = { kind: "agent", agentId: null, label: "" };
  const finish = (status: CallStatus, outcome: string) => {
    row.status = status;
    row.outcome = outcome;
    row.startedAt = status === "VOICEMAIL" ? nowIso : null;
    row.endedAt = nowIso;
  };

  const hours = isOpen(config, now);
  trace.push(`Business hours: ${hours.label} · today ${hours.hours} → ${hours.open ? "open" : "closed"}`);
  let route = true;
  if (!hours.open) {
    if (config.afterHours === "voicemail") {
      trace.push("After-hours behaviour: voicemail");
      if (config.voicemail.enabled) {
        trace.push(`Played the voicemail greeting: "${config.voicemail.greeting.slice(0, 80)}${config.voicemail.greeting.length > 80 ? "…" : ""}"`);
        finish("VOICEMAIL", "Sent to voicemail (after hours)");
        routedTo = { kind: "voicemail", agentId: null, label: "Voicemail" };
      } else {
        trace.push("Voicemail is turned off → call not answered");
        finish("MISSED", "Closed: voicemail disabled");
        routedTo = { kind: "rejected", agentId: null, label: "Not answered" };
      }
      route = false;
    } else if (config.afterHours === "forward") {
      trace.push(`After-hours behaviour: forward to ${config.forwardNumber ?? "(no number)"}`);
      row.status = "TRANSFERRED";
      row.transferredTo = config.forwardNumber ?? "After-hours line";
      row.outcome = `Forwarded to ${row.transferredTo} (after hours)`;
      row.endedAt = nowIso;
      routedTo = { kind: "human", agentId: null, label: row.transferredTo };
      route = false;
    } else {
      trace.push("After-hours behaviour: AI agents keep answering");
    }
  }

  if (route) {
    const queueSize = callTable(db).filter((c) => c.organizationId === organizationId && c.status === "QUEUED").length;
    if (queueSize >= config.queue.maxSize) {
      trace.push(`Queue is full (${queueSize}/${config.queue.maxSize}) → ${config.fallback.message || "caller asked to call back"}`);
      finish("MISSED", "Queue full");
      routedTo = { kind: "rejected", agentId: null, label: "Queue full" };
    } else {
      const usable = (id: string | null) => {
        const a = agentInfo(db, organizationId, id);
        return a && a.status === "PUBLISHED" ? a : null;
      };
      let chosen: { agentId: string | null; human: boolean; label: string } | null = null;
      const rules = [...config.routing].filter((r) => r.enabled).sort((x, y) => x.priority - y.priority);
      const skipped = config.routing.filter((r) => !r.enabled).length;
      trace.push(`Evaluating ${rules.length} routing rule${rules.length === 1 ? "" : "s"}${skipped ? ` (${skipped} disabled)` : ""}`);
      for (const r of rules) {
        if (!ruleMatches(r, { language, intent, vip, from, to })) continue;
        if (!r.agentId) {
          if (config.fallback.humanNumber) {
            chosen = { agentId: null, human: true, label: config.fallback.humanNumber };
            trace.push(`Rule "${r.name}" (${r.condition}) matched → a person at ${config.fallback.humanNumber}`);
            break;
          }
          trace.push(`Rule "${r.name}" (${r.condition}) matched but no human number is set → skipped`);
          continue;
        }
        const a = usable(r.agentId);
        const name = agentInfo(db, organizationId, r.agentId)?.name ?? "unknown agent";
        if (a) {
          chosen = { agentId: a.id, human: false, label: a.name };
          trace.push(`Rule "${r.name}" (${r.condition}) matched → ${a.name}`);
          break;
        }
        trace.push(`Rule "${r.name}" (${r.condition}) matched but ${name} is not live → skipped`);
      }
      if (!chosen) {
        const def = usable(config.defaultAgentId);
        if (def) {
          chosen = { agentId: def.id, human: false, label: def.name };
          trace.push(`No rule matched → default agent ${def.name}`);
        } else {
          const fb = usable(config.fallback.agentId);
          if (fb) {
            chosen = { agentId: fb.id, human: false, label: fb.name };
            trace.push(`Default agent unavailable → fallback agent ${fb.name}`);
          } else if (config.fallback.humanNumber) {
            chosen = { agentId: null, human: true, label: config.fallback.humanNumber };
            trace.push(`No live agent available → fallback to a person at ${config.fallback.humanNumber}`);
          }
        }
      }
      if (!chosen) {
        if (config.voicemail.enabled) {
          trace.push("No agent or person available → voicemail");
          finish("VOICEMAIL", "Sent to voicemail (no agent available)");
          routedTo = { kind: "voicemail", agentId: null, label: "Voicemail" };
        } else {
          trace.push("No agent or person available and voicemail is off → not answered");
          finish("MISSED", "No agent available");
          routedTo = { kind: "rejected", agentId: null, label: "Not answered" };
        }
      } else if (chosen.human) {
        row.status = "TRANSFERRED";
        row.transferredTo = chosen.label;
        row.outcome = `Transferred to ${chosen.label}`;
        row.endedAt = nowIso;
        row.esc = true;
        routedTo = { kind: "human", agentId: null, label: chosen.label };
      } else {
        row.agentId = chosen.agentId;
        const waitSec = Math.min(config.queue.maxWaitSec, 4 + queueSize * rng.int(8, 15));
        row.sim = { waitSec, ringSec: rng.int(4, 8), talkSec: rng.int(45, 110), scenario: null, intent };
        trace.push(`Queued for ${chosen.label}: ${queueSize} ahead (max ${config.queue.maxSize}), estimated wait ${waitSec}s`);
        if (config.recording.enabled) trace.push(config.recording.announce ? "Recording on: the caller hears the recording announcement" : "Recording on (no announcement)");
        routedTo = { kind: "agent", agentId: chosen.agentId, label: chosen.label };
      }
    }
  }

  callTable(db).unshift(row);
  logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceCall", entityId: row.id, newValue: { direction: "inbound", simulated: true, status: row.status, agentId: row.agentId, language } });
  return { call: callView(db, row), decision: trace, routedTo };
}

/* ================================================================== routes */

function requireCall(ctx: OrgContext, id: string): CallRow {
  const c = callTable(ctx.db).find((x) => x.id === id && x.organizationId === ctx.organizationId);
  if (!c || !ofManagedAgent(ctx)(c)) throw notFound("Call", "CALL_NOT_FOUND");
  return c;
}

function routes(r: Router) {
  r.org.get(
    "/voice/calls",
    (ctx) => {
      const { db, organizationId, query } = ctx;
      advanceCalls(db, organizationId);
      const tz = orgTimeZone(db, organizationId);
      const statuses = qs.list(query, "status");
      const direction = qs.str(query, "direction");
      const agentId = qs.str(query, "agentId");
      const sentiment = qs.str(query, "sentiment");
      const from = qs.str(query, "from");
      const to = qs.str(query, "to");
      if (from && to && from > to) throw badRequest("The start date must be before the end date.", "INVALID_DATE_RANGE");
      const search = qs.str(query, "search");
      const rows = callTable(db)
        .filter((c) => c.organizationId === organizationId)
        .filter(ofManagedAgent(ctx))
        .filter((c) => !statuses.length || statuses.includes(c.status))
        .filter((c) => !direction || c.direction === direction)
        .filter((c) => !agentId || c.agentId === agentId)
        .filter((c) => !sentiment || c.sentiment === sentiment)
        .filter((c) => {
          if (!from && !to) return true;
          const day = zoned(Date.parse(callAt(c)), tz).date;
          return (!from || day >= from) && (!to || day <= to);
        })
        .filter((c) => matchesSearch(search, c.customer.name, c.customer.phone, c.from, c.to, c.id, c.outcome, agentInfo(db, organizationId, c.agentId)?.name));
      const q = qs.str(query, "sort") ? query : { ...query, sort: "startedAt", order: "desc" };
      const page = paginate(rows, q, { sorters: { startedAt: callAt, durationSec: (c) => c.durationSec, createdAt: (c) => c.createdAt, cost: (c) => c.cost }, defaultSort: "startedAt", defaultOrder: "desc" });
      return { ...page, items: page.items.map((c) => callView(db, c)) };
    },
    { permission: "voice:read" },
  );

  r.org.get(
    "/voice/calls/live",
    (ctx): LiveCallBoard => {
      const { db, organizationId } = ctx;
      advanceCalls(db, organizationId);
      const tz = orgTimeZone(db, organizationId);
      const today = zoned(Date.now(), tz).date;
      const mine = callTable(db).filter((c) => c.organizationId === organizationId).filter(ofManagedAgent(ctx));
      const by = (s: CallStatus) => mine.filter((c) => c.status === s);
      const asc = (k: (c: CallRow) => string | null) => (x: CallRow, y: CallRow) => (k(x) ?? "").localeCompare(k(y) ?? "");
      return {
        ringing: by("RINGING").sort(asc((c) => c.ringingAt ?? c.queuedAt)).map((c) => callView(db, c)),
        inProgress: by("IN_PROGRESS").sort(asc((c) => c.startedAt)).map((c) => callView(db, c)),
        queued: by("QUEUED").sort(asc((c) => c.queuedAt)).map((c) => callView(db, c)),
        scheduled: by("SCHEDULED")
          .filter((c) => !!c.scheduledAt && zoned(Date.parse(c.scheduledAt), tz).date <= today)
          .concat(by("SCHEDULED").filter((c) => !!c.scheduledAt && zoned(Date.parse(c.scheduledAt), tz).date > today))
          .sort(asc((c) => c.scheduledAt))
          .map((c) => callView(db, c)),
        serverTime: new Date().toISOString(),
        telephony: "simulated",
      };
    },
    { permission: "voice:read" },
  );

  r.org.get("/voice/calls/config", (ctx) => callEngineConfig(ctx.db, ctx.organizationId), { permission: "voice:read" });

  r.org.put(
    "/voice/calls/config",
    (ctx) => {
      const before = structuredClone(callEngineConfig(ctx.db, ctx.organizationId));
      const next = validateConfig(ctx, ctx.body);
      const map = ((ctx.db as Record<string, unknown>).voiceCallEngine ??= {}) as Record<string, CallEngineConfig>;
      map[ctx.organizationId] = next;
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "CallEngineConfig", entityId: ctx.organizationId, oldValue: before as unknown as Record<string, unknown>, newValue: next as unknown as Record<string, unknown> });
      return next;
    },
    { permission: "voice:manage" },
  );

  r.org.post(
    "/voice/calls/outbound",
    (ctx) => {
      const { db, organizationId } = ctx;
      const body = (ctx.body ?? {}) as Record<string, unknown>;
      const errors: Record<string, string[]> = {};
      const agentId = typeof body.agentId === "string" ? body.agentId : "";
      const agent = agentInfo(db, organizationId, agentId);
      if (!agentId) errors.agentId = ["Choose a voice agent"];
      else if (!agent) throw notFound("Voice agent", "AGENT_NOT_FOUND");
      const to = typeof body.to === "string" ? body.to.trim() : "";
      if (!validPhone(to)) errors.to = ["Enter a valid phone number, e.g. +91 98765 43210"];
      const name = typeof body.customerName === "string" ? body.customerName.trim() : "";
      if (name.length < 2 || name.length > 80) errors.customerName = ["Between 2 and 80 characters"];
      let scheduledAt: string | null = null;
      if (body.scheduledAt) {
        const t = Date.parse(String(body.scheduledAt));
        if (!Number.isFinite(t)) errors.scheduledAt = ["Invalid date"];
        else if (t < Date.now() - MIN) errors.scheduledAt = ["Must be in the future"];
        else if (t > Date.now() + 30 * DAY) errors.scheduledAt = ["At most 30 days ahead"];
        else scheduledAt = new Date(t).toISOString();
      }
      if (Object.keys(errors).length) throw badRequest(Object.values(errors)[0]![0]!, "VALIDATION_FAILED", errors);
      if (agent!.status !== "PUBLISHED") throw badRequest(`${agent!.name} is not live. Publish the agent before placing calls.`, "AGENT_NOT_PUBLISHED", { agentId: ["Agent is not published"] });
      const now = new Date().toISOString();
      const rng = prng(hashSeed(now + to));
      const scenario = pickScenario(rng, agent!.template, { escalate: false });
      const row: CallRow = {
        id: uid("vcl"),
        organizationId,
        direction: "outbound",
        status: scheduledAt && Date.parse(scheduledAt) > Date.now() ? "SCHEDULED" : "QUEUED",
        agentId: agent!.id,
        from: ORG_NUMBER,
        to,
        customer: { name, phone: to },
        queuedAt: scheduledAt && Date.parse(scheduledAt) > Date.now() ? null : now,
        startedAt: null,
        endedAt: null,
        scheduledAt,
        durationSec: 0,
        waitSec: 0,
        outcome: null,
        transferredTo: null,
        attempts: 1,
        recordingId: null,
        conversationId: null,
        sentiment: null,
        language: agent!.language,
        providerKey: "elevenlabs",
        cost: 0,
        createdAt: now,
        sim: { waitSec: 3, ringSec: rng.int(8, 16), talkSec: rng.int(60, 150), scenario: scenario.id, intent: scenario.intent, miss: rng.chance(0.1) },
      };
      callTable(db).unshift(row);
      logAudit(ctx, { module: MODULE, action: "CREATE", entityType: "VoiceCall", entityId: row.id, newValue: { direction: "outbound", agentId: row.agentId, to, scheduledAt } });
      return callView(db, row);
    },
    { permission: "voice:create" },
  );

  r.org.post("/voice/calls/simulate-inbound", (ctx) => simulateInbound(ctx), { permission: "voice:create" });

  r.org.get(
    "/voice/calls/:id",
    (ctx) => {
      advanceCalls(ctx.db, ctx.organizationId);
      return callDetail(ctx.db, requireCall(ctx, ctx.params.id!));
    },
    { permission: "voice:read" },
  );

  r.org.post(
    "/voice/calls/:id/transfer",
    (ctx) => {
      advanceCalls(ctx.db, ctx.organizationId);
      const c = requireCall(ctx, ctx.params.id!);
      const target = typeof ctx.body?.target === "string" ? ctx.body.target.trim() : "";
      if (target.length < 2 || target.length > 120) throw badRequest("Enter who to transfer the call to.", "VALIDATION_FAILED", { target: ["Required"] });
      if (c.status !== "IN_PROGRESS" && c.status !== "RINGING" && c.status !== "QUEUED") throw conflict("Only active calls can be transferred.", "CALL_NOT_ACTIVE");
      const now = Date.now();
      if (c.status === "IN_PROGRESS") completeCall(ctx.db, c, now, "TRANSFERRED", target);
      else {
        c.status = "TRANSFERRED";
        c.transferredTo = target;
        c.outcome = `Transferred to ${target}`;
        c.endedAt = new Date(now).toISOString();
        c.waitSec = c.queuedAt ? Math.round((now - Date.parse(c.queuedAt)) / 1000) : 0;
      }
      c.esc = true;
      delete c.sim;
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceCall", entityId: c.id, newValue: { status: c.status, transferredTo: target } });
      return callDetail(ctx.db, c);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/calls/:id/end",
    (ctx) => {
      advanceCalls(ctx.db, ctx.organizationId);
      const c = requireCall(ctx, ctx.params.id!);
      const now = Date.now();
      if (c.status === "IN_PROGRESS") completeCall(ctx.db, c, now, "COMPLETED");
      else if (c.status === "QUEUED" || c.status === "RINGING" || c.status === "SCHEDULED") {
        const wasScheduled = c.status === "SCHEDULED";
        c.status = "MISSED";
        c.outcome = wasScheduled ? "Cancelled before dialing" : "Ended before it was answered";
        c.endedAt = new Date(now).toISOString();
        c.waitSec = c.queuedAt ? Math.max(0, Math.round((now - Date.parse(c.queuedAt)) / 1000)) : 0;
      } else throw conflict("This call has already ended.", "CALL_NOT_ACTIVE");
      delete c.sim;
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceCall", entityId: c.id, newValue: { status: c.status, endedBy: "operator" } });
      return callDetail(ctx.db, c);
    },
    { permission: "voice:create" },
  );

  r.org.post(
    "/voice/calls/:id/retry",
    (ctx) => {
      advanceCalls(ctx.db, ctx.organizationId);
      const c = requireCall(ctx, ctx.params.id!);
      const config = callEngineConfig(ctx.db, ctx.organizationId);
      if (c.status !== "MISSED" && c.status !== "FAILED") throw conflict("Only missed or failed calls can be retried.", "CALL_NOT_RETRYABLE");
      if (c.attempts >= config.retry.maxAttempts) throw conflict(`This call has reached the retry limit (${config.retry.maxAttempts} attempts).`, "RETRY_LIMIT_REACHED");
      const agent = agentInfo(ctx.db, ctx.organizationId, c.agentId);
      if (agent && agent.status !== "PUBLISHED") throw badRequest(`${agent.name} is not live, so the call can't be retried.`, "AGENT_NOT_PUBLISHED");
      const now = new Date().toISOString();
      const rng = prng(hashSeed(c.id + now));
      c.attempts += 1;
      c.status = "QUEUED";
      c.queuedAt = now;
      c.startedAt = null;
      c.endedAt = null;
      c.ringingAt = null;
      c.durationSec = 0;
      c.waitSec = 0;
      c.outcome = null;
      c.sentiment = null;
      c.cost = 0;
      c.scheduledAt = null;
      c.sim = { waitSec: 3, ringSec: rng.int(6, 14), talkSec: rng.int(60, 150), scenario: null, intent: c.intent ?? null };
      logAudit(ctx, { module: MODULE, action: "UPDATE", entityType: "VoiceCall", entityId: c.id, newValue: { status: "QUEUED", attempts: c.attempts } });
      return callDetail(ctx.db, c);
    },
    { permission: "voice:create" },
  );
}

const mockModule: MockModule = {
  name: "voice-calls",
  seed: (db) => seedDemo(db),
  routes,
};

export { mockModule as module };
