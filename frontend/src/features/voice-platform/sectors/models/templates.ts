import { AGENT_TEMPLATES } from "@/features/voice-platform/shared/models/constants";
import type { AgentTemplate } from "@/features/voice-platform/shared/models/types";

/** Templates that fit a department, matched on its name. Every template stays available. */
const SUGGESTED: [RegExp, AgentTemplate[]][] = [
  [/sales|business development|revenue|partner/i, ["sales", "appointments"]],
  [/market|growth/i, ["reminders", "sales"]],
  [/support|success|service|care/i, ["support", "receptionist"]],
  [/\bhr\b|human|people|talent|recruit/i, ["recruiter", "interviewer"]],
  [/financ|account|billing|collection/i, ["collections", "reminders"]],
  [/operation|admin|office/i, ["receptionist", "appointments"]],
  [/health|clinic|patient/i, ["healthcare", "appointments"]],
];

export function templatesFor(department: string): { featured: AgentTemplate[]; rest: AgentTemplate[] } {
  const featured = SUGGESTED.find(([re]) => re.test(department))?.[1] ?? [];
  return { featured, rest: AGENT_TEMPLATES.map((t) => t.value).filter((v) => v !== "custom" && !featured.includes(v)) };
}
