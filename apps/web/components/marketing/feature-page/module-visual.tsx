import dynamic from "next/dynamic";
import type { ModuleId } from "@/config/modules";
import { AnalyticsDashboardLazy } from "@/components/marketing/visuals/analytics-dashboard-lazy";

/*
 * Each feature page shows one module's visual, so each visual is its own chunk: /features/voice no
 * longer downloads the WhatsApp, CRM, RAG… visuals. They stay server-rendered (they sit in the hero,
 * above the fold), so the page paints at full size with no layout shift.
 */
const visuals: Record<ModuleId, React.ComponentType> = {
  agents: dynamic(() => import("@/components/marketing/visuals/agent-builder-visual").then((m) => m.AgentBuilderVisual)),
  voice: dynamic(() => import("@/components/marketing/visuals/voice-visual").then((m) => m.VoiceVisual)),
  whatsapp: dynamic(() => import("@/components/marketing/visuals/whatsapp-visual").then((m) => m.WhatsAppVisual)),
  crm: dynamic(() => import("@/components/marketing/visuals/crm-visual").then((m) => m.CrmVisual)),
  knowledge: dynamic(() => import("@/components/marketing/visuals/rag-visual").then((m) => m.RagVisual)),
  analytics: AnalyticsDashboardLazy,
  workflows: dynamic(() => import("@/components/marketing/visuals/workflow-visual").then((m) => m.WorkflowVisual)),
};

/** The animated product visual for a module. Every visual is decorative (aria-hidden). */
export function ModuleVisual({ id }: { id: ModuleId }) {
  const Visual = visuals[id];
  return <Visual />;
}
