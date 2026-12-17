import { Stagger, StaggerItem } from "@wavenexa/ui-components";
import { Section, SectionHeading } from "@/modules/marketing/components/section";
import { SiteIcon } from "@/shared/icons";
import type { FeaturePageContent } from "@/modules/marketing/constants/feature-pages";

export function UseCases({ name, content }: { name: string; content: FeaturePageContent }) {
  return (
    <Section id="use-cases">
      <SectionHeading
        id="use-cases"
        kicker="Use cases"
        title="Built for the teams"
        highlight="that own the outcome."
        lead={`How support, sales and operations teams put ${name} to work.`}
      />
      <Stagger inView role="list" className="mt-14 grid gap-5 md:grid-cols-2">
        {content.useCases.map((u) => (
          <StaggerItem
            key={u.title}
            role="listitem"
            className="flex gap-5 rounded-2xl border border-primary/10 bg-white p-6 transition-[border-color,box-shadow] duration-300 hover:border-primary/25 hover:shadow-lg sm:p-7"
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary">
              <SiteIcon name={u.icon} className="size-5" />
            </span>
            <span>
              <span className="block font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-primary">{u.team}</span>
              <h3 className="mt-1.5 text-lg font-bold text-foreground">{u.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{u.body}</p>
            </span>
          </StaggerItem>
        ))}
      </Stagger>
    </Section>
  );
}
