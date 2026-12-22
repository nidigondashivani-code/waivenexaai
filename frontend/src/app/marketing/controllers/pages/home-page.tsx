import { SupportLauncher } from "@/features/support/SupportLauncher";
import { dynamic } from "@/shared/controllers/router";
import { FeatureSplit } from "@/app/marketing/views/components/feature-split";
import { JsonLd } from "@/app/marketing/views/components/json-ld";
import { Analytics } from "@/app/marketing/views/components/sections/analytics";
import { FinalCta } from "@/app/marketing/views/components/sections/final-cta";
import { Hero } from "@/app/marketing/views/components/sections/hero";
import { PlatformOverview } from "@/app/marketing/views/components/sections/platform-overview";
import { ProductEcosystem } from "@/app/marketing/views/components/sections/product-ecosystem";
import { TrustedBy } from "@/app/marketing/views/components/sections/trusted-by";
import { VoiceExperience } from "@/app/marketing/views/components/sections/voice-experience";
import {
  AgentBuilderVisualLazy as AgentBuilderVisual,
  RagVisualLazy as RagVisual,
  VoiceVisualLazy as VoiceVisual,
  WhatsAppVisualLazy as WhatsAppVisual,
  WorkflowVisualLazy as WorkflowVisual,
} from "@/app/marketing/views/components/visuals/lazy-visuals";
import { SectionSkeleton } from "@/shared/views/components/lazy";
import { featurePath, getModule } from "@/config/modules";
import { featureSections } from "@/config/site";

/*
 * Code splitting on the landing page: the hero renders immediately; the product visuals below it load
 * as the visitor scrolls near them (lazy-visuals.tsx); Pricing and FAQ are interactive client sections,
 * so their JavaScript is split into separate chunks.
 */
const Pricing = dynamic(() => import("@/app/marketing/views/components/sections/pricing").then((m) => m.Pricing), {
  loading: () => <SectionSkeleton label="Loading pricing" />,
});
const Faq = dynamic(() => import("@/app/marketing/views/components/sections/faq").then((m) => m.Faq), {
  loading: () => <SectionSkeleton label="Loading questions" />,
});

export default function HomePage() {
  return (
    <>
      <JsonLd />
      <Hero />
      <VoiceExperience />
      <TrustedBy />
      <PlatformOverview />
      <ProductEcosystem />
      <FeatureSplit id="agent-builder" content={featureSections.agentBuilder} visual={<AgentBuilderVisual />} href={featurePath(getModule("agents"))} />
      <FeatureSplit id="voice" content={featureSections.voice} visual={<VoiceVisual />} href={featurePath(getModule("voice"))} reverse tinted />
      <FeatureSplit id="whatsapp" content={featureSections.whatsapp} visual={<WhatsAppVisual />} href={featurePath(getModule("whatsapp"))} />
      <FeatureSplit id="knowledge" content={featureSections.knowledge} visual={<RagVisual />} href={featurePath(getModule("knowledge"))} reverse tinted />
      <FeatureSplit id="workflows" content={featureSections.workflows} visual={<WorkflowVisual />} href={featurePath(getModule("workflows"))} />
      <Analytics />
      <Pricing />
      <Faq />
      <FinalCta />
      <SupportLauncher scope="public" />
    </>
  );
}
