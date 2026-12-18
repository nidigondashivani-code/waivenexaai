import { CalendarDays, Globe, Mail, MessageCircle, Mic, Search, Sparkles, Users, Volume2, Wrench, type LucideIcon } from "lucide-react";
import { WORKFLOW_STEP_TYPES } from "@/features/voice-platform/shared/models/constants";
import type { VoiceWorkflow, WorkflowStepType } from "@/features/voice-platform/shared/models/types";

export const STEP_ICONS: Record<WorkflowStepType, LucideIcon> = {
  agent_input: Mic,
  knowledge_search: Search,
  tool: Wrench,
  api_call: Globe,
  crm: Users,
  calendar: CalendarDays,
  email: Mail,
  whatsapp: MessageCircle,
  generate_response: Sparkles,
  voice_output: Volume2,
};

/** Steps whose connector is not configured yet: their runs are simulated. */
export const SIMULATED_STEP_TYPES: WorkflowStepType[] = ["crm", "email", "whatsapp"];

export const stepDescription = (t: WorkflowStepType) => WORKFLOW_STEP_TYPES.find((s) => s.value === t)?.description ?? "";

export const WORKFLOW_STATUSES: { value: VoiceWorkflow["status"]; label: string; variant: "success" | "secondary" | "warning" }[] = [
  { value: "ACTIVE", label: "Active", variant: "success" },
  { value: "DRAFT", label: "Draft", variant: "secondary" },
  { value: "PAUSED", label: "Paused", variant: "warning" },
];
