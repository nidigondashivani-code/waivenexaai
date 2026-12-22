import { CountUp } from "../count-up";
import { branding } from "@/config/branding";
import { Stagger, StaggerItem } from "@wavenexa/ui";
import { GlassCard, Section, SectionHeading } from "@/app/marketing/views/components/section";
import { SiteIcon } from "@/shared/views/icons";
import { platformMetrics, platformPillars } from "@/config/site";

export function PlatformOverview() {
  return (
    <Section id="platform">
      <SectionHeading
        id="platform"
        kicker="Platform overview"
        title="One platform for every"
        highlight="customer conversation."
        lead={`Stop stitching together bots, dialers and helpdesk plugins. ${branding.name} gives every channel the same brain, the same data and the same guardrails.`}
      />

      <Stagger inView className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {platformPillars.map((p) => (
          <StaggerItem key={p.title}>
            <GlassCard interactive className="group h-full p-6">
              <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary transition-colors duration-300 group-hover:bg-primary group-hover:text-white">
                <SiteIcon name={p.icon} className="size-5" />
              </span>
              <h3 className="mt-5 text-lg font-bold tracking-tight text-foreground">{p.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
            </GlassCard>
          </StaggerItem>
        ))}
      </Stagger>

      <dl className="mt-10 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-primary/10 bg-primary/10 lg:grid-cols-4">
        {platformMetrics.map((m) => (
          <div key={m.label} className="flex min-w-0 flex-col-reverse gap-1 bg-white px-3 py-5 text-center sm:px-6 sm:py-6">
            <dt className="text-xs leading-snug text-muted-foreground sm:text-sm">{m.label}</dt>
            <dd className="text-gradient text-2xl font-extrabold tracking-tight sm:text-3xl lg:text-4xl"><CountUp value={m.value} /></dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
