import { Stagger, StaggerItem } from "@wavenexa/ui-components";
import { Section, SectionHeading } from "@/modules/marketing/components/section";
import { getModule } from "@/config/modules";
import type { FeaturePageContent } from "@/modules/marketing/constants/feature-pages";
import { ModuleCard } from "./module-card";

export function RelatedProducts({ name, content }: { name: string; content: FeaturePageContent }) {
  return (
    <Section id="related" className="bg-gradient-to-b from-white via-primary-soft/20 to-white">
      <SectionHeading
        id="related"
        kicker="Better together"
        title={`Works with ${name}:`}
        highlight="the rest of the platform."
        lead="Every product shares the same agents, customer memory, knowledge and analytics, so each one you add makes the others smarter."
      />
      <Stagger inView role="list" className="mt-14 grid gap-5 md:grid-cols-3">
        {content.related.map((id) => (
          <StaggerItem key={id} role="listitem">
            <ModuleCard mod={getModule(id)} />
          </StaggerItem>
        ))}
      </Stagger>
    </Section>
  );
}
