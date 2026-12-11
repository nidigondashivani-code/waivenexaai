import { FeatureSplit } from "@/components/feature-split";
import { Footer } from "@/components/layout/footer";
import { Navbar } from "@/components/layout/navbar";
import { Analytics } from "@/components/sections/analytics";
import { Faq } from "@/components/sections/faq";
import { FinalCta } from "@/components/sections/final-cta";
import { Hero } from "@/components/sections/hero";
import { Integrations } from "@/components/sections/integrations";
import { PlatformOverview } from "@/components/sections/platform-overview";
import { Pricing } from "@/components/sections/pricing";
import { ProductEcosystem } from "@/components/sections/product-ecosystem";
import { Security } from "@/components/sections/security";
import { Testimonials } from "@/components/sections/testimonials";
import { TrustedBy } from "@/components/sections/trusted-by";
import { AgentBuilderVisual } from "@/components/visuals/agent-builder-visual";
import { RagVisual } from "@/components/visuals/rag-visual";
import { VoiceVisual } from "@/components/visuals/voice-visual";
import { WhatsAppVisual } from "@/components/visuals/whatsapp-visual";
import { WorkflowVisual } from "@/components/visuals/workflow-visual";
import { JsonLd } from "@/components/json-ld";
import { featureSections } from "@/lib/site";

export default function HomePage() {
  return (
    <>
      <JsonLd />
      <Navbar />
      <main id="main">
        <Hero />
        <TrustedBy />
        <PlatformOverview />
        <ProductEcosystem />
        <FeatureSplit id="agent-builder" content={featureSections.agentBuilder} visual={<AgentBuilderVisual />} />
        <FeatureSplit id="voice" content={featureSections.voice} visual={<VoiceVisual />} reverse tinted />
        <FeatureSplit id="whatsapp" content={featureSections.whatsapp} visual={<WhatsAppVisual />} />
        <FeatureSplit id="knowledge" content={featureSections.knowledge} visual={<RagVisual />} reverse tinted />
        <FeatureSplit id="workflows" content={featureSections.workflows} visual={<WorkflowVisual />} />
        <Analytics />
        <Integrations />
        <Security />
        <Pricing />
        <Testimonials />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
