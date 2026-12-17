import { dynamic } from "@/shared/controllers/router";
import { BlockSkeleton, LazyInView } from "@/shared/views/components/lazy";

/*
 * Below-the-fold product visuals on the landing page. They are decorative (aria-hidden) and animated
 * with framer-motion, so their code is fetched only when a visitor scrolls near them. The placeholders
 * match each visual's rendered size so nothing jumps when the real one swaps in.
 */

function lazyVisual(load: () => Promise<React.ComponentType>, placeholder: string) {
  const Visual = dynamic(load, { ssr: false, loading: () => <BlockSkeleton className={placeholder} /> });
  function LazyVisual() {
    return (
      <LazyInView fallback={<BlockSkeleton className={placeholder} />}>
        <Visual />
      </LazyInView>
    );
  }
  return LazyVisual;
}

export const AgentBuilderVisualLazy = lazyVisual(() => import("./agent-builder-visual").then((m) => m.AgentBuilderVisual), "h-[404px] sm:h-[444px]");
export const VoiceVisualLazy = lazyVisual(() => import("./voice-visual").then((m) => m.VoiceVisual), "h-[565px] sm:h-[539px]");
export const WhatsAppVisualLazy = lazyVisual(() => import("./whatsapp-visual").then((m) => m.WhatsAppVisual), "mx-auto h-[585px] max-w-[340px] rounded-[2.6rem]");
export const RagVisualLazy = lazyVisual(() => import("./rag-visual").then((m) => m.RagVisual), "h-[569px] sm:h-[542px]");
export const WorkflowVisualLazy = lazyVisual(() => import("./workflow-visual").then((m) => m.WorkflowVisual), "h-[484px] sm:h-[492px]");
export const AnalyticsDashboardInView = lazyVisual(() => import("./analytics-dashboard").then((m) => m.AnalyticsDashboard), "h-[611px] sm:h-[534px]");
