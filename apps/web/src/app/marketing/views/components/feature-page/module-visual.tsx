import { dynamic } from "@/shared/controllers/router";
import type { ModuleId } from "@/config/modules";
import { AnalyticsDashboardLazy } from "@/app/marketing/views/components/visuals/analytics-dashboard-lazy";

/*
 * Each feature page shows one module's visual, so each visual is its own chunk: /features/voice no
 * longer downloads the WhatsApp, CRM, RAG… visuals. The visual renders once its chunk has loaded.
 */
const visuals: Record<ModuleId, React.ComponentType> = {
  agents: dynamic(() => import("@/app/marketing/views/components/visuals/agent-builder-visual").then((m) => m.AgentBuilderVisual)),
  voice: dynamic(() => import("@/app/marketing/views/components/visuals/voice-visual").then((m) => m.VoiceVisual)),
  whatsapp: dynamic(() => import("@/app/marketing/views/components/visuals/whatsapp-visual").then((m) => m.WhatsAppVisual)),
  crm: dynamic(() => import("@/app/marketing/views/components/visuals/crm-visual").then((m) => m.CrmVisual)),
  knowledge: dynamic(() => import("@/app/marketing/views/components/visuals/rag-visual").then((m) => m.RagVisual)),
  analytics: AnalyticsDashboardLazy,
  workflows: dynamic(() => import("@/app/marketing/views/components/visuals/workflow-visual").then((m) => m.WorkflowVisual)),
};

/** The animated product visual for a module. Every visual is decorative (aria-hidden). */
export function ModuleVisual({ id }: { id: ModuleId }) {
  const Visual = visuals[id];
  return <Visual />;
}
