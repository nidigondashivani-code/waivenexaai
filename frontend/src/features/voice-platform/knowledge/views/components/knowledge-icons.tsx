import { BookOpen, Database, FileText, HelpCircle, Plug, ShieldCheck, Sparkles, Workflow, type LucideIcon } from "lucide-react";
import type { KnowledgeSourceType } from "@/features/voice-platform/shared/models/types";

export const KNOWLEDGE_ICONS: Record<KnowledgeSourceType, LucideIcon> = {
  knowledge_base: BookOpen,
  document: FileText,
  faq: HelpCircle,
  policy: ShieldCheck,
  database: Database,
  api: Plug,
  workflow: Workflow,
  rag: Sparkles,
};
