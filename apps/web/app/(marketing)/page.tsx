import type { Metadata } from "next";
import { FeatureSplit } from "@/components/marketing/feature-split";
import { JsonLd } from "@/components/marketing/json-ld";
import { Analytics } from "@/components/marketing/sections/analytics";
import { Faq } from "@/components/marketing/sections/faq";
import { FinalCta } from "@/components/marketing/sections/final-cta";
import { Hero } from "@/components/marketing/sections/hero";
import { Integrations } from "@/components/marketing/sections/integrations";
import { PlatformOverview } from "@/components/marketing/sections/platform-overview";
import { Pricing } from "@/components/marketing/sections/pricing";
import { ProductEcosystem } from "@/components/marketing/sections/product-ecosystem";
import { Security } from "@/components/marketing/sections/security";
import { Testimonials } from "@/components/marketing/sections/testimonials";
import { TrustedBy } from "@/components/marketing/sections/trusted-by";
import { AgentBuilderVisual } from "@/components/marketing/visuals/agent-builder-visual";
import { RagVisual } from "@/components/marketing/visuals/rag-visual";
import { VoiceVisual } from "@/components/marketing/visuals/voice-visual";
import { WhatsAppVisual } from "@/components/marketing/visuals/whatsapp-visual";
import { WorkflowVisual } from "@/components/marketing/visuals/workflow-visual";
import { featurePath, getModule } from "@/config/modules";
import { featureSections } from "@/lib/site";

export const metadata: Metadata = {
  alternates: { canonical: "/" },
  openGraph: { url: "/" },
};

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
      <Testimonials />
      <Faq />
      <FinalCta />
    </>
  );
}
