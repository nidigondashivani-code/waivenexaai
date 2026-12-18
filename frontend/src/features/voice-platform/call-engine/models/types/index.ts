/**
 * Call Engine API shapes that extend the Voice Platform contract (shared/types). Kept next to the
 * module that owns them; the mock API (src/services/mock/modules/voice/calls.ts) and the UI share them.
 */
import type { CallStatus, VoiceCall } from "@/features/voice-platform/shared/models/types";

export type CallEventKind = "scheduled" | "queued" | "ringing" | "answered" | "voicemail" | "transferred" | "ended" | "retried";

export interface CallTimelineEvent {
  kind: CallEventKind;
  label: string;
  at: string;
  detail: string | null;
}

/** `GET voice/calls/:id`: the call plus its derived timeline. */
export interface VoiceCallDetail extends VoiceCall {
  timeline: CallTimelineEvent[];
  /** Detected (or requested) caller intent, when known. */
  intent: string | null;
  escalated: boolean;
}

/** `GET voice/calls/live`: the live board. Statuses advance with time (simulated telephony). */
export interface LiveCallBoard {
  ringing: VoiceCall[];
  inProgress: VoiceCall[];
  queued: VoiceCall[];
  scheduled: VoiceCall[];
  serverTime: string;
  /** Always "simulated" until a carrier adapter is added. */
  telephony: "simulated" | "carrier";
}

export interface OutboundCallInput {
  agentId: string;
  to: string;
  customerName: string;
  /** ISO time; omitted = dial now. */
  scheduledAt?: string | null;
}

export interface SimulateInboundInput {
  from?: string;
  language?: string;
  intent?: string;
  vip?: boolean;
  customerName?: string;
}

export interface SimulateInboundResult {
  call: VoiceCall;
  /** Human-readable routing trace, in order. */
  decision: string[];
  routedTo: { kind: "agent" | "human" | "voicemail" | "rejected"; agentId: string | null; label: string };
}

export const ACTIVE_CALL_STATUSES: CallStatus[] = ["QUEUED", "RINGING", "IN_PROGRESS"];
export const RETRYABLE_CALL_STATUSES: CallStatus[] = ["MISSED", "FAILED"];
