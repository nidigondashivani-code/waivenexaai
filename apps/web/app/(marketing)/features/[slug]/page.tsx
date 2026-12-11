import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Capabilities } from "@/components/marketing/feature-page/capabilities";
import { FeatureCta } from "@/components/marketing/feature-page/feature-cta";
import { FeatureFaq } from "@/components/marketing/feature-page/feature-faq";
import { FeatureHero } from "@/components/marketing/feature-page/feature-hero";
import { FeatureJsonLd } from "@/components/marketing/feature-page/feature-json-ld";
import { HowItWorks } from "@/components/marketing/feature-page/how-it-works";
import { RelatedProducts } from "@/components/marketing/feature-page/related-products";
import { StatsStrip } from "@/components/marketing/feature-page/stats-strip";
import { UseCases } from "@/components/marketing/feature-page/use-cases";
import { featurePath, getModuleBySlug, modules } from "@/config/modules";
import { getFeaturePage } from "@/lib/feature-pages";

type Props = { params: Promise<{ slug: string }> };

/** Only the registered modules have a page; any other slug is a static 404. */
export const dynamicParams = false;

export function generateStaticParams() {
  return modules.map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const mod = getModuleBySlug((await params).slug);
  if (!mod) return {};
  const content = getFeaturePage(mod.id);
  const title = `${mod.name}: ${content.tagline}`;
  const url = featurePath(mod);
  return {
    title,
    description: content.description,
    alternates: { canonical: url },
    openGraph: { type: "website", url, title, description: content.description },
    twitter: { card: "summary_large_image", title, description: content.description },
  };
}

export default async function FeaturePage({ params }: Props) {
  const mod = getModuleBySlug((await params).slug);
  if (!mod) notFound();
  const content = getFeaturePage(mod.id);

  return (
    <>
      <FeatureJsonLd mod={mod} content={content} />
      <FeatureHero mod={mod} content={content} />
      <StatsStrip name={mod.name} content={content} />
      <Capabilities name={mod.name} content={content} />
      <HowItWorks name={mod.name} content={content} />
      <UseCases name={mod.name} content={content} />
      <RelatedProducts name={mod.name} content={content} />
      <FeatureFaq name={mod.name} items={content.faqs} />
      <FeatureCta mod={mod} />
    </>
  );
}
