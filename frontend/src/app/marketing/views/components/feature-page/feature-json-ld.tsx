import { StructuredData } from "../json-ld";
import { featurePath, type PlatformModule } from "@/config/modules";
import { routes } from "@/config/routes";
import type { FeaturePageContent } from "@/app/marketing/models/constants/feature-pages";
import { siteConfig } from "@/config/site";

/** Breadcrumb and FAQ structured data for a product page. */
export function FeatureJsonLd({ mod, content }: { mod: PlatformModule; content: FeaturePageContent }) {
  const abs = (path: string) => new URL(path, siteConfig.url).toString();
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: abs(routes.home) },
        { "@type": "ListItem", position: 2, name: "Products", item: abs(routes.features) },
        { "@type": "ListItem", position: 3, name: mod.name, item: abs(featurePath(mod)) },
      ],
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: content.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
  return <StructuredData data={data} />;
}
