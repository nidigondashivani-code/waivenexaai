import * as React from "react";
import { cn, Reveal } from "@wavenexa/ui";

/** Page section with consistent vertical rhythm and an accessible heading link. */
export function Section({
  id,
  labelledBy,
  className,
  containerClassName,
  children,
}: {
  id: string;
  labelledBy?: string;
  className?: string;
  containerClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={labelledBy ?? `${id}-title`} className={cn("relative py-12 sm:py-20 lg:py-24", className)}>
      <div className={cn("container-site", containerClassName)}>{children}</div>
    </section>
  );
}

/** Small pill label that sits above a section title. */
export function Kicker({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-soft/60 px-3 py-1",
        "font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-primary-soft-foreground",
        className,
      )}
    >
      <span aria-hidden className="size-1.5 rounded-full bg-primary" />
      {children}
    </span>
  );
}

/** Kicker + title (with gradient highlight) + lead paragraph. */
export function SectionHeading({
  id,
  kicker,
  title,
  highlight,
  lead,
  align = "center",
  className,
  as: Heading = "h2",
}: {
  id: string;
  kicker?: string;
  title: React.ReactNode;
  highlight?: React.ReactNode;
  lead?: React.ReactNode;
  align?: "center" | "left";
  className?: string;
  as?: "h1" | "h2";
}) {
  return (
    <Reveal
      inView
      className={cn("flex max-w-3xl flex-col gap-4", align === "center" ? "mx-auto items-center text-center" : "items-start text-left", className)}
    >
      {kicker && <Kicker>{kicker}</Kicker>}
      <Heading id={`${id}-title`} className="text-balance [overflow-wrap:anywhere] text-[clamp(1.6rem,7vw,1.875rem)] font-extrabold tracking-[-0.03em] text-foreground sm:text-4xl lg:text-5xl">
        {title} {highlight && <span className="text-gradient">{highlight}</span>}
      </Heading>
      {lead && <p className="text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">{lead}</p>}
    </Reveal>
  );
}

/** Frosted glass card with an optional lift-on-hover micro-interaction. */
export function GlassCard({
  className,
  interactive = false,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { interactive?: boolean }) {
  return (
    <div
      className={cn(
        "glass-card rounded-2xl",
        interactive &&
          "transition-[transform,box-shadow,border-color] duration-300 ease-out hover:-translate-y-1 hover:border-primary/30 hover:shadow-xl motion-reduce:hover:translate-y-0",
        className,
      )}
      {...props}
    />
  );
}
