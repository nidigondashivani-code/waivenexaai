import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { ArrowRight } from "lucide-react";
import { cn, Reveal, Stagger, StaggerItem } from "@wavenexa/ui";
import { Kicker, Section } from "@/app/marketing/views/components/section";
import { SiteIcon, type IconName } from "@/shared/views/icons";

export type FeatureContent = {
  eyebrow: string;
  title: string;
  highlight: string;
  body: string;
  points: readonly { icon: IconName; title: string; body: string }[];
};

/** Copy + capability grid on one side, an animated product visual on the other. */
export function FeatureSplit({
  id,
  content,
  visual,
  reverse = false,
  tinted = false,
  href,
}: {
  id: string;
  content: FeatureContent;
  visual: React.ReactNode;
  reverse?: boolean;
  tinted?: boolean;
  /** The product's feature page; adds an "Explore" link under the capabilities. */
  href?: string;
}) {
  return (
    <Section id={id} className={cn(tinted && "bg-gradient-to-b from-white via-primary-soft/25 to-white")}>
      <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div className={cn("flex flex-col", reverse && "lg:order-2")}>
          <Reveal inView>
            <Kicker>{content.eyebrow}</Kicker>
            <h2 id={`${id}-title`} className="mt-5 text-balance text-3xl font-extrabold tracking-[-0.03em] text-foreground sm:text-4xl lg:text-[2.75rem] lg:leading-[1.1]">
              {content.title} <span className="text-gradient">{content.highlight}</span>
            </h2>
            <p className="mt-5 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">{content.body}</p>
          </Reveal>

          <Stagger inView className="mt-9 grid gap-x-6 gap-y-6 sm:grid-cols-2">
            {content.points.map((p) => (
              <StaggerItem key={p.title} className="flex gap-3.5">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-primary/12 bg-primary-soft/70 text-primary">
                  <SiteIcon name={p.icon} className="size-[18px]" />
                </span>
                <span>
                  <h3 className="text-sm font-bold text-foreground">{p.title}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{p.body}</p>
                </span>
              </StaggerItem>
            ))}
          </Stagger>

          {href && (
            <Reveal inView className="mt-9">
              <Link
                href={href}
                className="group inline-flex items-center gap-1.5 rounded-md text-sm font-semibold text-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
              >
                Explore {content.eyebrow}
                <ArrowRight aria-hidden className="size-4 transition-transform duration-200 group-hover:translate-x-1 motion-reduce:transform-none" />
              </Link>
            </Reveal>
          )}
        </div>

        <Reveal inView preset="scaleIn" className={cn("relative", reverse && "lg:order-1")}>
          <div aria-hidden className="absolute inset-6 -z-10 rounded-[2rem] bg-primary/15 blur-3xl" />
          {visual}
        </Reveal>
      </div>
    </Section>
  );
}

/** Browser-like frame shared by the product visuals. */
export function VisualFrame({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <div aria-hidden className={cn("glass-card overflow-hidden rounded-3xl", className)}>
      <div className="flex items-center gap-2 border-b border-primary/10 bg-white/70 px-4 py-3">
        <span className="size-2.5 rounded-full bg-[#ff5f57]" />
        <span className="size-2.5 rounded-full bg-[#febc2e]" />
        <span className="size-2.5 rounded-full bg-[#28c840]" />
        <span className="ml-3 truncate font-mono text-[11px] text-muted-foreground">{title}</span>
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}
