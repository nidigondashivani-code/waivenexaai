import { Reveal, Stagger, StaggerItem } from "@wavenexa/ui-components";
import { Kicker } from "@/modules/marketing/components/section";
import { FeatureCta } from "@/modules/marketing/components/feature-page/feature-cta";
import { ModuleCard } from "@/modules/marketing/components/feature-page/module-card";
import { moduleGroups, modules } from "@/config/modules";
import { featurePages } from "@/modules/marketing/constants/feature-pages";

export default function FeaturesPage() {
  return (
    <>
      <section aria-labelledby="features-title" className="relative overflow-hidden pt-[calc(var(--nav-height)+3rem)] pb-8 lg:pt-[calc(var(--nav-height)+4.5rem)]">
        <div aria-hidden className="bg-aurora absolute inset-0 -z-10" />
        <div aria-hidden className="bg-dot-grid mask-fade-b absolute inset-x-0 top-0 -z-10 h-[480px] opacity-60" />
        <div className="container-site">
          <Reveal preset="rise" className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <Kicker>Products</Kicker>
            <h1
              id="features-title"
              className="mt-6 text-balance text-[2.4rem] font-extrabold leading-[1.06] tracking-[-0.04em] text-foreground sm:text-5xl lg:text-6xl"
            >
              Seven products. <span className="text-gradient">One connected platform.</span>
            </h1>
            <p className="mt-6 text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              Start with the channel you need today. Every product you add shares the same agents, knowledge, customer memory and
              analytics, so the whole platform gets smarter together.
            </p>
          </Reveal>
        </div>
      </section>

      {moduleGroups.map((group) => {
        const items = modules.filter((m) => m.group === group.id);
        if (items.length === 0) return null;
        const headingId = `group-${group.id}-title`;
        return (
          <section key={group.id} aria-labelledby={headingId} className="py-10 sm:py-12">
            <div className="container-site">
              <h2 id={headingId} className="font-mono text-xs font-medium uppercase tracking-[0.16em] text-muted-foreground">
                {group.label}
              </h2>
              <Stagger inView role="list" className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {items.map((m) => (
                  <StaggerItem key={m.id} role="listitem">
                    <ModuleCard mod={m} description={featurePages[m.id].hero.lead} />
                  </StaggerItem>
                ))}
              </Stagger>
            </div>
          </section>
        );
      })}

      <FeatureCta />
    </>
  );
}
