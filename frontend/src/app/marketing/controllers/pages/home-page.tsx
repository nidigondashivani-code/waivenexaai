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
import {
  AgentBuilderVisualLazy as AgentBuilderVisual,
  RagVisualLazy as RagVisual,
  VoiceVisualLazy as VoiceVisual,
  WhatsAppVisualLazy as WhatsAppVisual,
  WorkflowVisualLazy as WorkflowVisual,
} from "@/app/marketing/views/components/visuals/lazy-visuals";
import { LazyInView, SectionSkeleton } from "@/shared/views/components/lazy";
import { featurePath, getModule } from "@/config/modules";
import { featureSections } from "@/config/site";

// Keep hash targets available while the interactive sections are off screen.
const VoiceExperience = dynamic(() => import("@/app/marketing/views/components/sections/voice-experience").then((m) => m.VoiceExperience), {
  loading: () => <div id="voice-experience"><SectionSkeleton label="Loading voices" /></div>,
});
const Pricing = dynamic(() => import("@/app/marketing/views/components/sections/pricing").then((m) => m.Pricing), {
  loading: () => <div id="pricing"><SectionSkeleton label="Loading pricing" /></div>,
});
const Faq = dynamic(() => import("@/app/marketing/views/components/sections/faq").then((m) => m.Faq), {
  loading: () => <div id="faq"><SectionSkeleton label="Loading questions" /></div>,
});

function DeferredSection({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <LazyInView rootMargin="800px 0px" fallback={<div id={id} className="min-h-screen" />}>
      {children}
    </LazyInView>
  );
}

export default function HomePage() {
  return (
    <>
      <JsonLd />
      <Hero />
      <LazyInView rootMargin="80px 0px" fallback={<div id="voice-experience" className="min-h-screen" />}>
        <VoiceExperience />
      </LazyInView>
      <LazyInView fallback={<div className="min-h-48" />}>
        <TrustedBy />
      </LazyInView>
      <DeferredSection id="platform">
        <PlatformOverview />
      </DeferredSection>
      <DeferredSection id="products">
        <ProductEcosystem />
      </DeferredSection>
      <DeferredSection id="agent-builder">
        <FeatureSplit id="agent-builder" content={featureSections.agentBuilder} visual={<AgentBuilderVisual />} href={featurePath(getModule("agents"))} />
      </DeferredSection>
      <DeferredSection id="voice">
        <FeatureSplit id="voice" content={featureSections.voice} visual={<VoiceVisual />} href={featurePath(getModule("voice"))} reverse tinted />
      </DeferredSection>
      <DeferredSection id="whatsapp">
        <FeatureSplit id="whatsapp" content={featureSections.whatsapp} visual={<WhatsAppVisual />} href={featurePath(getModule("whatsapp"))} />
      </DeferredSection>
      <DeferredSection id="knowledge">
        <FeatureSplit id="knowledge" content={featureSections.knowledge} visual={<RagVisual />} href={featurePath(getModule("knowledge"))} reverse tinted />
      </DeferredSection>
      <DeferredSection id="workflows">
        <FeatureSplit id="workflows" content={featureSections.workflows} visual={<WorkflowVisual />} href={featurePath(getModule("workflows"))} />
      </DeferredSection>
      <DeferredSection id="analytics">
        <Analytics />
      </DeferredSection>
      <DeferredSection id="pricing">
        <Pricing />
      </DeferredSection>
      <DeferredSection id="faq">
        <Faq />
      </DeferredSection>
      <DeferredSection id="contact">
        <FinalCta />
      </DeferredSection>
      <SupportLauncher scope="public" />
    </>
  );
}
