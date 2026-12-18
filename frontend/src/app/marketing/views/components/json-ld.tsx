import { useEffect } from "react";
import { faqs, pricingTiers, siteConfig } from "@/config/site";

/** Structured data for rich results: organisation, product offers and FAQ. */
export function JsonLd() {
  const data = [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      name: siteConfig.name,
      url: siteConfig.url,
      logo: `${siteConfig.url}/favicon.svg`,
    },
    {
      "@context": "https://schema.org",
      "@type": "SoftwareApplication",
      name: siteConfig.name,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web",
      description: siteConfig.description,
      offers: pricingTiers
        .filter((t) => t.monthly !== null)
        .map((t) => ({ "@type": "Offer", name: t.name, price: t.monthly, priceCurrency: "USD" })),
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    },
  ];
  return <StructuredData data={data} />;
}

/** React client rendering does not execute script elements. Keep JSON-LD in the document head. */
export function StructuredData({ data }: { data: unknown }) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  useEffect(() => {
    const element = document.createElement("script");
    element.type = "application/ld+json";
    element.textContent = json;
    document.head.append(element);
    return () => element.remove();
  }, [json]);
  return null;
}
