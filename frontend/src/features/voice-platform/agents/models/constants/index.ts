/** Agent builder option lists (plain data: used by the UI and the mock API). */
import type { AgentStatus, AgentTestResult, VoiceAgent } from "@/features/voice-platform/shared/models/types";

/** Actions an agent may take during a call (workflow step 7). */
export const AGENT_ACTIONS: { value: string; label: string; description: string }[] = [
  { value: "book_appointment", label: "Book appointment", description: "Check availability and book a slot" },
  { value: "create_ticket", label: "Create ticket", description: "Open a support ticket with the call summary" },
  { value: "send_email", label: "Send email", description: "Email a confirmation or summary" },
  { value: "send_whatsapp", label: "Send WhatsApp", description: "Send a WhatsApp follow-up" },
  { value: "update_crm", label: "Update CRM", description: "Log the call and update the contact" },
  { value: "take_message", label: "Take a message", description: "Record a message for a teammate" },
  { value: "transfer_call", label: "Transfer call", description: "Hand over to a person or another agent" },
];
export const AGENT_ACTION_VALUES = AGENT_ACTIONS.map((a) => a.value);

export const AFTER_HOURS_OPTIONS: { value: VoiceAgent["workflow"]["afterHours"]; label: string; description: string }[] = [
  { value: "ai", label: "Keep answering", description: "The agent works 24/7" },
  { value: "message", label: "Take a message", description: "Collect details for a call back" },
  { value: "voicemail", label: "Voicemail", description: "Play a greeting and record" },
  { value: "transfer", label: "Transfer", description: "Forward to the on-call number" },
];

export const TRANSFER_TARGET_TYPES: { value: "department" | "team" | "phone" | "agent"; label: string }[] = [
  { value: "department", label: "Department" },
  { value: "team", label: "Team" },
  { value: "phone", label: "Phone number" },
  { value: "agent", label: "Another agent" },
];

/** Avatar tile colors (hex, rendered as the tile background). */
export const AVATAR_COLORS = ["#2563EB", "#7C3AED", "#0891B2", "#059669", "#D97706", "#DB2777", "#4F46E5", "#DC2626", "#0F766E", "#475569"] as const;

export const AVATAR_EMOJIS = ["🤖", "🎧", "📞", "🚀", "📅", "🩺", "💼", "🏦", "💬", "⭐", "🧠", "🌟"] as const;

export const AGENT_STATUSES: { value: AgentStatus; label: string }[] = [
  { value: "PUBLISHED", label: "Live" },
  { value: "TESTING", label: "Testing" },
  { value: "DRAFT", label: "Draft" },
  { value: "PAUSED", label: "Paused" },
];

export const STRESS_LEVELS = [10, 50, 100] as const;

/** Phone numbers as entered in the deployment step: "+1 415 555 0101". */
export const PHONE_PATTERN = /^\+\d[\d\s().-]{6,18}\d$/;

/** The ten builder steps. `key` is used in readiness items. */
export const BUILDER_STEPS = [
  { step: 1, key: "basics", title: "Basic information", description: "Name, avatar, role and department" },
  { step: 2, key: "voice", title: "Voice profile", description: "How the agent sounds" },
  { step: 3, key: "personality", title: "Personality", description: "Tone, greeting and instructions" },
  { step: 4, key: "language", title: "Language", description: "Primary and secondary languages" },
  { step: 5, key: "knowledge", title: "Knowledge base", description: "What the agent knows" },
  { step: 6, key: "memory", title: "Memory", description: "What the agent remembers" },
  { step: 7, key: "workflow", title: "Workflow", description: "Actions, escalation and transfers" },
  { step: 8, key: "deployment", title: "Deployment", description: "Channels and numbers" },
  { step: 9, key: "testing", title: "Testing", description: "Simulate calls and load" },
  { step: 10, key: "publish", title: "Publish", description: "Review and go live" },
] as const;

/** `GET /voice/agents/:id/readiness`: what publishing requires (`required`) or recommends. */
export interface AgentReadinessItem {
  key: string;
  label: string;
  ok: boolean;
  required: boolean;
  step: number;
  hint: string;
}

export interface AgentReadiness {
  ready: boolean;
  missing: string[];
  warnings: string[];
  items: AgentReadinessItem[];
}

export type AgentTestKind = AgentTestResult["kind"];
