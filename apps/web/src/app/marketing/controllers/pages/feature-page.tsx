import * as React from "react";
import { Capabilities } from "@/app/marketing/views/components/feature-page/capabilities";
import { FeatureCta } from "@/app/marketing/views/components/feature-page/feature-cta";
import { FeatureFaq } from "@/app/marketing/views/components/feature-page/feature-faq";
import { FeatureHero } from "@/app/marketing/views/components/feature-page/feature-hero";
import { FeatureJsonLd } from "@/app/marketing/views/components/feature-page/feature-json-ld";
import { HowItWorks } from "@/app/marketing/views/components/feature-page/how-it-works";
import { RelatedProducts } from "@/app/marketing/views/components/feature-page/related-products";
import { StatsStrip } from "@/app/marketing/views/components/feature-page/stats-strip";
import { UseCases } from "@/app/marketing/views/components/feature-page/use-cases";
import { getModuleBySlug } from "@/config/modules";
import { useParams } from "@/shared/controllers/router";
import { getFeaturePage } from "@/app/marketing/models/constants/feature-pages";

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
