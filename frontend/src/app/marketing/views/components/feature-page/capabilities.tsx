import { Stagger, StaggerItem } from "@wavenexa/ui";
import { GlassCard, Section, SectionHeading } from "@/app/marketing/views/components/section";
import { SiteIcon } from "@/shared/views/icons";
import type { FeaturePageContent } from "@/app/marketing/models/constants/feature-pages";

export function Capabilities({ name, content }: { name: string; content: FeaturePageContent }) {
  return (
    <Section id="capabilities">
      <SectionHeading
        id="capabilities"
        kicker="Capabilities"
        title={`Everything ${name} needs`}
        highlight="to run in production."
        lead={content.description}
      />
      <Stagger inView role="list" className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {content.capabilities.map((c) => (
          <StaggerItem key={c.title} role="listitem">
            <GlassCard interactive className="flex h-full flex-col gap-4 p-6">
              <span className="grid size-11 place-items-center rounded-xl border border-primary/12 bg-primary-soft/70 text-primary">
                <SiteIcon name={c.icon} className="size-5" />
              </span>
              <h3 className="text-base font-bold text-foreground">{c.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{c.body}</p>
            </GlassCard>
          </StaggerItem>
        ))}
      </Stagger>
    </Section>
  );
}
