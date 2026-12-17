/** Option lists used across the Voice Platform (plain data, safe for tests and the mock API). */
import type { AgentPersonality, AgentTemplate, DeploymentChannel, KnowledgeSourceType, WorkflowStepType } from "../types";

/** Languages offered for agents, profiles and settings (BCP 47). */
export const VOICE_LANGUAGES = [
  "en-US", "en-GB", "en-IN", "en-AU", "hi-IN", "ta-IN", "te-IN", "bn-IN", "mr-IN", "es-ES", "es-MX", "fr-FR", "de-DE",
  "it-IT", "pt-BR", "nl-NL", "ar-SA", "ja-JP", "ko-KR", "zh-CN",
] as const;

const displayNames = typeof Intl !== "undefined" && "DisplayNames" in Intl ? new Intl.DisplayNames(["en"], { type: "language" }) : null;

/** "en-IN" → "English (India)". */
export function languageName(code: string | null | undefined): string {
  if (!code) return "—";
  try {
    return displayNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export const languageOptions = (codes: readonly string[] = VOICE_LANGUAGES) => codes.map((c) => ({ value: c, label: languageName(c), description: c }));

export const VOICE_ACCENTS = ["American", "British", "Indian", "Australian", "Irish", "Scottish", "Hindi", "Tamil", "Spanish", "Mexican", "French", "German", "Italian", "Brazilian", "Arabic", "Japanese", "Neutral"] as const;

export const VOICE_EMOTIONS = ["neutral", "warm", "cheerful", "calm", "confident", "empathetic", "excited", "serious", "friendly", "authoritative"] as const;

export const SPEAKING_STYLES = ["Conversational", "Narration", "Customer service", "Sales", "News", "Assistant", "Storytelling", "Announcer", "Meditative", "Professional"] as const;

export const PERSONALITIES: { value: AgentPersonality; label: string; description: string; traits: string[] }[] = [
  { value: "professional", label: "Professional", description: "Clear, efficient and courteous. The safe default.", traits: ["concise", "courteous", "accurate"] },
  { value: "friendly", label: "Friendly", description: "Warm and upbeat; builds rapport quickly.", traits: ["warm", "upbeat", "patient"] },
  { value: "sales", label: "Sales", description: "Persuasive and goal-driven; handles objections.", traits: ["persuasive", "energetic", "goal-driven"] },
  { value: "formal", label: "Formal", description: "Polite and precise; suited to banking, legal and healthcare.", traits: ["polite", "precise", "reserved"] },
  { value: "technical", label: "Technical", description: "Detailed, step-by-step troubleshooting.", traits: ["detailed", "methodical", "patient"] },
  { value: "custom", label: "Custom", description: "Write your own instructions.", traits: [] },
];

export const AGENT_TEMPLATES: { value: AgentTemplate; label: string; description: string; role: string; category: string }[] = [
  { value: "receptionist", label: "AI Receptionist", description: "Answers calls, routes callers and takes messages.", role: "Front desk receptionist", category: "Front office" },
  { value: "sales", label: "AI Sales Agent", description: "Qualifies leads, pitches and books demos.", role: "Sales development representative", category: "Sales" },
  { value: "support", label: "AI Customer Support", description: "Resolves questions from your knowledge base.", role: "Customer support specialist", category: "Customer service" },
  { value: "recruiter", label: "AI Recruiter", description: "Screens candidates and schedules interviews.", role: "Talent acquisition partner", category: "Human resources" },
  { value: "interviewer", label: "AI Interview Agent", description: "Runs structured first-round interviews.", role: "Interviewer", category: "Human resources" },
  { value: "appointments", label: "AI Appointment Booking", description: "Books, reschedules and confirms appointments.", role: "Scheduling coordinator", category: "Operations" },
  { value: "collections", label: "AI Collection Agent", description: "Polite payment reminders and promise-to-pay.", role: "Collections specialist", category: "Finance" },
  { value: "reminders", label: "AI Reminder Agent", description: "Outbound reminders and confirmations.", role: "Reminder assistant", category: "Operations" },
  { value: "healthcare", label: "AI Healthcare Assistant", description: "Patient intake, triage questions and bookings.", role: "Patient services assistant", category: "Healthcare" },
  { value: "banking", label: "AI Banking Assistant", description: "Account questions, card services and KYC follow-up.", role: "Banking assistant", category: "Financial services" },
  { value: "custom", label: "Custom agent", description: "Start from a blank agent.", role: "", category: "" },
];

export const templateLabel = (t: AgentTemplate) => AGENT_TEMPLATES.find((x) => x.value === t)?.label ?? t;

export const DEPLOYMENT_CHANNELS: { value: DeploymentChannel; label: string; description: string }[] = [
  { value: "website", label: "Website", description: "Voice widget on your site" },
  { value: "phone", label: "Phone", description: "Inbound and outbound calls" },
  { value: "whatsapp", label: "WhatsApp", description: "Voice notes and calls" },
  { value: "crm", label: "CRM", description: "Click-to-call from records" },
  { value: "slack", label: "Slack", description: "Huddles and voice messages" },
  { value: "teams", label: "Microsoft Teams", description: "Teams calls and meetings" },
  { value: "api", label: "API", description: "Embed with the REST / streaming API" },
];

export const KNOWLEDGE_TYPES: { value: KnowledgeSourceType; label: string }[] = [
  { value: "knowledge_base", label: "Knowledge base" },
  { value: "document", label: "Documents" },
  { value: "faq", label: "FAQs" },
  { value: "policy", label: "Policies" },
  { value: "database", label: "Database" },
  { value: "api", label: "API" },
  { value: "workflow", label: "Workflow" },
  { value: "rag", label: "RAG collection" },
];

export const WORKFLOW_STEP_TYPES: { value: WorkflowStepType; label: string; description: string }[] = [
  { value: "agent_input", label: "Voice agent", description: "Caller speech, transcribed" },
  { value: "knowledge_search", label: "Knowledge search", description: "Retrieve grounded answers" },
  { value: "tool", label: "Tool execution", description: "Run a function or action" },
  { value: "api_call", label: "API call", description: "Call an external REST API" },
  { value: "crm", label: "CRM", description: "Look up or update a contact" },
  { value: "calendar", label: "Calendar", description: "Check availability, book slots" },
  { value: "email", label: "Email", description: "Send a confirmation or summary" },
  { value: "whatsapp", label: "WhatsApp", description: "Send a follow-up message" },
  { value: "generate_response", label: "Generate response", description: "LLM composes the answer" },
  { value: "voice_output", label: "Voice output", description: "Synthesize and stream speech" },
];
