import { dynamic } from "@/shared/router";
import { FeatureSplit } from "@/modules/marketing/components/feature-split";
import { JsonLd } from "@/modules/marketing/components/json-ld";
import { Analytics } from "@/modules/marketing/components/sections/analytics";
import { FinalCta } from "@/modules/marketing/components/sections/final-cta";
import { Hero } from "@/modules/marketing/components/sections/hero";
import { Integrations } from "@/modules/marketing/components/sections/integrations";
import { PlatformOverview } from "@/modules/marketing/components/sections/platform-overview";
import { ProductEcosystem } from "@/modules/marketing/components/sections/product-ecosystem";
import { Security } from "@/modules/marketing/components/sections/security";
import { TrustedBy } from "@/modules/marketing/components/sections/trusted-by";
import {
  AgentBuilderVisualLazy as AgentBuilderVisual,
  RagVisualLazy as RagVisual,
  VoiceVisualLazy as VoiceVisual,
  WhatsAppVisualLazy as WhatsAppVisual,
  WorkflowVisualLazy as WorkflowVisual,
} from "@/modules/marketing/components/visuals/lazy-visuals";
import { SectionSkeleton } from "@/shared/components/lazy";
import { featurePath, getModule } from "@/config/modules";
import { featureSections } from "@/config/site";

/*
 * Code splitting on the landing page: the hero renders immediately; the product visuals below it load
 * as the visitor scrolls near them (lazy-visuals.tsx); Pricing and FAQ are interactive client sections,
 * so their JavaScript is split into separate chunks.
 */
const Pricing = dynamic(() => import("@/modules/marketing/components/sections/pricing").then((m) => m.Pricing), {
  loading: () => <SectionSkeleton label="Loading pricing" />,
});
const Faq = dynamic(() => import("@/modules/marketing/components/sections/faq").then((m) => m.Faq), {
  loading: () => <SectionSkeleton label="Loading questions" />,
});

export default function HomePage() {
  return (
    <>
      <JsonLd />
      <Hero />
      <TrustedBy />
      <PlatformOverview />
      <ProductEcosystem />
      <FeatureSplit id="agent-builder" content={featureSections.agentBuilder} visual={<AgentBuilderVisual />} href={featurePath(getModule("agents"))} />
      <FeatureSplit id="voice" content={featureSections.voice} visual={<VoiceVisual />} href={featurePath(getModule("voice"))} reverse tinted />
      <FeatureSplit id="whatsapp" content={featureSections.whatsapp} visual={<WhatsAppVisual />} href={featurePath(getModule("whatsapp"))} />
      <FeatureSplit id="knowledge" content={featureSections.knowledge} visual={<RagVisual />} href={featurePath(getModule("knowledge"))} reverse tinted />
      <FeatureSplit id="workflows" content={featureSections.workflows} visual={<WorkflowVisual />} href={featurePath(getModule("workflows"))} />
      <Analytics />
      <Integrations />
      <Security />
      <Pricing />
      <Faq />
      <FinalCta />
    </>
  );
}
