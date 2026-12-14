import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { FeatureSplit } from "@/components/marketing/feature-split";
import { JsonLd } from "@/components/marketing/json-ld";
import { Analytics } from "@/components/marketing/sections/analytics";
import { FinalCta } from "@/components/marketing/sections/final-cta";
import { Hero } from "@/components/marketing/sections/hero";
import { Integrations } from "@/components/marketing/sections/integrations";
import { PlatformOverview } from "@/components/marketing/sections/platform-overview";
import { ProductEcosystem } from "@/components/marketing/sections/product-ecosystem";
import { Security } from "@/components/marketing/sections/security";
import { Testimonials } from "@/components/marketing/sections/testimonials";
import { TrustedBy } from "@/components/marketing/sections/trusted-by";
import {
  AgentBuilderVisualLazy as AgentBuilderVisual,
  RagVisualLazy as RagVisual,
  VoiceVisualLazy as VoiceVisual,
  WhatsAppVisualLazy as WhatsAppVisual,
  WorkflowVisualLazy as WorkflowVisual,
} from "@/components/marketing/visuals/lazy-visuals";
import { SectionSkeleton } from "@/components/lazy";
import { featurePath, getModule } from "@/config/modules";
import { featureSections } from "@/lib/site";

/*
 * Code splitting on the landing page: the hero renders immediately; the product visuals below it load
 * as the visitor scrolls near them (lazy-visuals.tsx); Pricing and FAQ are interactive client sections,
 * so their JavaScript is split into separate chunks. Their text is still server-rendered for SEO.
 */
const Pricing = dynamic(() => import("@/components/marketing/sections/pricing").then((m) => m.Pricing), {
  loading: () => <SectionSkeleton label="Loading pricing" />,
});
const Faq = dynamic(() => import("@/components/marketing/sections/faq").then((m) => m.Faq), {
  loading: () => <SectionSkeleton label="Loading questions" />,
});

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
