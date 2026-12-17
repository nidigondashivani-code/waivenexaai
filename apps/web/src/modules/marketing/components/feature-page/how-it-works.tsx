import { Stagger, StaggerItem } from "@wavenexa/ui-components";
import { Section, SectionHeading } from "@/modules/marketing/components/section";
import type { FeaturePageContent } from "@/modules/marketing/constants/feature-pages";

export function HowItWorks({ name, content }: { name: string; content: FeaturePageContent }) {
  return (
    <Section id="how-it-works" className="bg-gradient-to-b from-white via-primary-soft/25 to-white">
      <SectionHeading id="how-it-works" kicker="How it works" title={`Live with ${name}`} highlight="in three steps." />
      <Stagger inView role="list" className="relative mt-14 grid gap-5 lg:grid-cols-3">
        <div aria-hidden className="absolute left-[16%] right-[16%] top-7 hidden h-px bg-gradient-to-r from-primary/0 via-primary/30 to-primary/0 lg:block" />
        {content.steps.map((s, i) => (
          <StaggerItem key={s.title} role="listitem" className="relative flex flex-col items-center rounded-2xl px-4 text-center">
            <span
              aria-hidden
              className="relative grid size-14 place-items-center rounded-2xl bg-brand-gradient font-mono text-lg font-bold text-white shadow-glow"
            >
              {String(i + 1).padStart(2, "0")}
            </span>
            <h3 className="mt-6 text-lg font-bold text-foreground">
              <span className="sr-only">Step {i + 1}: </span>
              {s.title}
            </h3>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">{s.body}</p>
          </StaggerItem>
        ))}
      </Stagger>
    </Section>
  );
}
