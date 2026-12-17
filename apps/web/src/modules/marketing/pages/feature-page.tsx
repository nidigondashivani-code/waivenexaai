import * as React from "react";
import { Capabilities } from "@/modules/marketing/components/feature-page/capabilities";
import { FeatureCta } from "@/modules/marketing/components/feature-page/feature-cta";
import { FeatureFaq } from "@/modules/marketing/components/feature-page/feature-faq";
import { FeatureHero } from "@/modules/marketing/components/feature-page/feature-hero";
import { FeatureJsonLd } from "@/modules/marketing/components/feature-page/feature-json-ld";
import { HowItWorks } from "@/modules/marketing/components/feature-page/how-it-works";
import { RelatedProducts } from "@/modules/marketing/components/feature-page/related-products";
import { StatsStrip } from "@/modules/marketing/components/feature-page/stats-strip";
import { UseCases } from "@/modules/marketing/components/feature-page/use-cases";
import { getModuleBySlug } from "@/config/modules";
import { useParams } from "@/shared/router";
import { getFeaturePage } from "@/modules/marketing/constants/feature-pages";

/** `/features/:slug`. Unknown slugs never get here: the route's loader answers them with a 404. */
export default function FeaturePage() {
  const mod = getModuleBySlug(useParams<{ slug: string }>().slug ?? "");
  if (!mod) return null;
  const content = getFeaturePage(mod.id);

  // Keyed by module: moving to another product's page starts its sections (and their animations) fresh.
  return (
    <React.Fragment key={mod.id}>
      <FeatureJsonLd mod={mod} content={content} />
      <FeatureHero mod={mod} content={content} />
      <StatsStrip name={mod.name} content={content} />
      <Capabilities name={mod.name} content={content} />
      <HowItWorks name={mod.name} content={content} />
      <UseCases name={mod.name} content={content} />
      <RelatedProducts name={mod.name} content={content} />
      <FeatureFaq name={mod.name} items={content.faqs} />
      <FeatureCta mod={mod} />
    </React.Fragment>
  );
}
