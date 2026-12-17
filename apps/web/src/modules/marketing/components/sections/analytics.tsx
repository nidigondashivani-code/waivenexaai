import { Check } from "lucide-react";
import { Reveal } from "@wavenexa/ui-components";
import { Section, SectionHeading } from "@/modules/marketing/components/section";
import { AnalyticsDashboardInView as AnalyticsDashboard } from "@/modules/marketing/components/visuals/lazy-visuals";
import { analyticsHighlights } from "@/config/site";

export function Analytics() {
  return (
    <Section id="analytics" className="bg-gradient-to-b from-white via-primary-soft/25 to-white">
      <SectionHeading
        id="analytics"
        kicker="Analytics dashboard"
        title="Know exactly what your"
        highlight="customers need."
        lead="Every call and chat becomes structured insight. Track resolution, revenue and quality in real time, and spot the next thing to automate."
      />
      <ul className="mx-auto mt-8 grid max-w-3xl gap-3 sm:grid-cols-2">
        {analyticsHighlights.map((h) => (
          <li key={h} className="flex items-start gap-2.5 text-sm text-foreground">
            <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-primary text-white">
              <Check aria-hidden className="size-3" />
            </span>
            {h}
          </li>
        ))}
      </ul>
      <Reveal inView preset="scaleIn" className="relative mx-auto mt-12 max-w-5xl">
        <div aria-hidden className="absolute inset-x-10 inset-y-8 -z-10 rounded-[2rem] bg-primary/20 blur-3xl" />
        <AnalyticsDashboard />
      </Reveal>
    </Section>
  );
}
