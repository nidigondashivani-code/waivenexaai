import type { ModuleId } from "@/config/modules";
import { AgentBuilderVisual } from "@/components/marketing/visuals/agent-builder-visual";
import { AnalyticsDashboardLazy } from "@/components/marketing/visuals/analytics-dashboard-lazy";
import { CrmVisual } from "@/components/marketing/visuals/crm-visual";
import { RagVisual } from "@/components/marketing/visuals/rag-visual";
import { VoiceVisual } from "@/components/marketing/visuals/voice-visual";
import { WhatsAppVisual } from "@/components/marketing/visuals/whatsapp-visual";
import { WorkflowVisual } from "@/components/marketing/visuals/workflow-visual";

const visuals: Record<ModuleId, React.ComponentType> = {
  agents: AgentBuilderVisual,
  voice: VoiceVisual,
  whatsapp: WhatsAppVisual,
  crm: CrmVisual,
  knowledge: RagVisual,
  analytics: AnalyticsDashboardLazy,
  workflows: WorkflowVisual,
};

/** The animated product visual for a module. Every visual is decorative (aria-hidden). */
export function ModuleVisual({ id }: { id: ModuleId }) {
  const Visual = visuals[id];
  return <Visual />;
}
